use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use futures_util::future::LocalBoxFuture;
use futures_util::stream::{LocalBoxStream, try_unfold};
use futures_util::{FutureExt, StreamExt, TryFutureExt, TryStreamExt};
use reqwest::header::{ACCEPT, ACCEPT_ENCODING};
use reqwest::{Client, Method, Response, StatusCode, Url};
use rsa::{BoxedUint, PublicKey as RsaKey};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::Sha512;

use crate::collection::{Tracks, parse_collection};
use crate::config::{Account, Output};
use crate::error::{Error, Result};
use crate::http::{client, expect, within};
use crate::library::LibrarySource;
use crate::receiver::ReceiverServer;
use crate::sse::{EventReader, ServerEvent};
use crate::tasks::{Together, together};
use crate::types::{ErrorCode, OutputMode, OutputState, Report};

const TIMEOUT: Duration = Duration::from_secs(10);
const COLLECTION_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tokens {
    jwt: String,
    refresh_token: String,
}

#[derive(Deserialize)]
struct PublicKey {
    n: String,
    e: String,
}

impl PublicKey {
    /// RSA-OAEP with SHA-512, as the server has it.
    fn encrypt(&self, text: &[u8]) -> Result<String> {
        let wrong = || Error::new("The server's key is not one to sign in with.");
        let number = |text: &str| {
            let bytes = URL_SAFE_NO_PAD
                .decode(text.trim_end_matches('='))
                .map_err(|_| wrong())?;
            Ok::<_, Error>(BoxedUint::from_be_slice_vartime(&bytes))
        };
        let key = RsaKey::new(number(&self.n)?, number(&self.e)?).map_err(|_| wrong())?;
        let encrypted = key.oaep_encrypt::<Sha512>(text).map_err(|_| wrong())?;
        Ok(STANDARD.encode(encrypted))
    }
}

/// Signs in: the name and password go encrypted with the server's key.
pub async fn sign_in(server: &str, name: &str, password: &str) -> Result<Account> {
    let client = client()?;
    within(TIMEOUT, async {
        let response = client.get(format!("{server}/public-key")).send().await?;
        let what = format!("{server} does not answer as a node-mp3stream server");
        let key: PublicKey = expect(response, &what)?.json().await?;
        let account = json!({ "name": name, "password": password }).to_string();
        let response = client
            .post(format!("{server}/authenticate"))
            .json(&json!({ "encryptedPayload": key.encrypt(account.as_bytes())? }))
            .send()
            .await?;
        if response.status() == StatusCode::UNAUTHORIZED {
            return Err(Error::new("The name or password is not right."));
        }
        let Tokens { jwt, refresh_token } = expect(response, "Unable to sign in")?.json().await?;
        Ok(Account {
            server: server.into(),
            jwt,
            refresh_token,
        })
    })
    .await
}

type Save = Box<dyn Fn(&Account) -> Result<()>>;

/// The server, for one account.
pub struct Server {
    client: Client,
    account: RefCell<Account>,
    save: Save,
    refreshing: RefCell<Option<Together<Result<()>>>>,
}

impl Server {
    pub fn new(account: Account, save: Save) -> Result<Rc<Self>> {
        Ok(Rc::new(Self {
            client: client()?,
            account: RefCell::new(account),
            save,
            refreshing: RefCell::default(),
        }))
    }

    fn url(&self, path: &str) -> String {
        format!("{}{path}", self.account.borrow().server)
    }

    async fn refresh(&self) -> Result<()> {
        let token = self.account.borrow().refresh_token.clone();
        let Tokens { jwt, refresh_token } = within(TIMEOUT, async {
            let response = self
                .client
                .post(self.url("/refresh-token"))
                .json(&json!({ "refreshToken": token }))
                .send()
                .await?;
            if matches!(
                response.status(),
                StatusCode::BAD_REQUEST | StatusCode::UNAUTHORIZED
            ) {
                return Err(Error::signed_out());
            }
            let response = expect(response, "Unable to refresh the sign-in")?;
            Ok(response.json().await?)
        })
        .await?;
        let account = {
            let mut account = self.account.borrow_mut();
            account.jwt = jwt;
            account.refresh_token = refresh_token;
            account.clone()
        };
        // the old refresh token is spent: without the new one it is signed out
        (self.save)(&account)
    }

    /// Once for all calls that ask for it at the same time. It goes on when
    /// those give up: the new token is not to be lost.
    fn refreshed(self: &Rc<Self>) -> Together<Result<()>> {
        self.refreshing
            .borrow_mut()
            .get_or_insert_with(|| {
                let me = self.clone();
                together(async move {
                    let result = me.refresh().await;
                    me.refreshing.borrow_mut().take();
                    result
                })
            })
            .clone()
    }

    /// A call as this account, with a new token when the old one is over.
    async fn call(
        self: &Rc<Self>,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Response> {
        let call = |jwt: &str| {
            let mut request = self
                .client
                .request(method.clone(), self.url(path))
                .bearer_auth(jwt);
            if let Some(body) = &body {
                request = request.json(body);
            }
            if path.starts_with("/stream") {
                request = request
                    .header(ACCEPT, "text/event-stream")
                    // packed, an event could wait for the next one
                    .header(ACCEPT_ENCODING, "identity");
            }
            request.send()
        };
        let jwt = self.account.borrow().jwt.clone();
        let response = call(&jwt).await?;
        if response.status() != StatusCode::UNAUTHORIZED {
            return Ok(response);
        }
        drop(response);
        if self.account.borrow().jwt == jwt {
            self.refreshed().await?;
        }
        let jwt = self.account.borrow().jwt.clone();
        Ok(call(&jwt).await?)
    }

    /// The server as one device of this player sees it.
    pub fn output(
        self: &Rc<Self>,
        output: &Output,
        state: impl Fn() -> OutputState + 'static,
    ) -> ServerOutput {
        ServerOutput(Rc::new(Device {
            server: self.clone(),
            client_id: output.client_id.clone(),
            name: output.name.clone(),
            state: Box::new(state),
            known: Cell::new(KNOWS_OUTPUT),
            takes_buffered: Cell::new(true),
        }))
    }

    async fn read_collection(self: Rc<Self>) -> Result<Tracks> {
        within(COLLECTION_TIMEOUT, async {
            let response = self
                .call(Method::GET, "/data/node-music.v2.json", None)
                .await?;
            let response = expect(response, "Unable to read the collection")?;
            parse_collection(&response.bytes().await?)
        })
        .await
    }

    /// A URL that plays the file, for a while, without signing in.
    async fn find_media_url(self: Rc<Self>, path: String) -> Result<String> {
        #[derive(Deserialize)]
        struct Media {
            url: String,
        }
        let media: Media = within(TIMEOUT, async {
            // a renderer's URL lives on while it is read; a browser's is over after 15 minutes
            let body = json!({ "path": path, "purpose": "renderer" });
            let response = self.call(Method::POST, "/api/media", Some(body)).await?;
            if response.status() == StatusCode::NOT_FOUND {
                return Err(Error::coded(
                    ErrorCode::MediaNotFound,
                    "The file is not on the server.",
                ));
            }
            let response = expect(response, "The server gave no address for the file")?;
            Ok(response.json().await?)
        })
        .await?;
        // at the address that works for this player: only the path is the server's
        let wrong = |_| Error::new("The server gave an address that is none.");
        let given = Url::parse(&media.url).map_err(wrong)?;
        let mut url = Url::parse(&self.account.borrow().server).map_err(wrong)?;
        url.set_path(given.path());
        Ok(url.into())
    }
}

impl LibrarySource for Rc<Server> {
    fn collection(&self) -> LocalBoxFuture<'static, Result<Tracks>> {
        self.clone().read_collection().boxed_local()
    }

    fn media_url(&self, path: &str) -> LocalBoxFuture<'static, Result<String>> {
        self.clone().find_media_url(path.to_owned()).boxed_local()
    }
}

// what the server takes of how the device is used: an older one refuses what it
// does not know
/// From 8.10.0.
const KNOWS_OUTPUT: u8 = 2;
/// From 8.9.0.
const KNOWS_SOUND: u8 = 1;

struct Device {
    server: Rc<Server>,
    client_id: String,
    name: String,
    /// How the device is used now.
    state: Box<dyn Fn() -> OutputState>,
    known: Cell<u8>,
    /// `bufferedMs` is from 9.1.0.
    takes_buffered: Cell<bool>,
}

#[derive(Serialize)]
struct Registration<'a> {
    name: &'a str,
    kind: &'a str,
    /// The app may set the sound of a shared device.
    #[serde(skip_serializing_if = "Option::is_none")]
    sound: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    output: Option<OutputState>,
}

impl Device {
    fn path(&self) -> String {
        format!("/api/playback/clients/{}", self.client_id)
    }

    /// Opens the event stream.
    async fn connect(&self) -> Result<Response> {
        let path = format!("/stream?clientId={}", self.client_id);
        let response = self.server.call(Method::GET, &path, None).await?;
        if matches!(
            response.status(),
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN
        ) {
            return Err(Error::signed_out());
        }
        expect(response, "The server refused the event stream")
    }

    /// Lets the account's devices play here; again every 20 seconds, to stay.
    async fn register(&self) -> Result<()> {
        loop {
            let (known, output) = (self.known.get(), (self.state)());
            let registration = Registration {
                name: &self.name,
                kind: "computer",
                sound: (known >= KNOWS_SOUND && output.mode == OutputMode::Shared).then_some(true),
                output: (known >= KNOWS_OUTPUT).then_some(output),
            };
            let extra = registration.sound.is_some() || registration.output.is_some();
            let body = serde_json::to_value(registration)?;
            let response = within(
                TIMEOUT,
                self.server.call(Method::PUT, &self.path(), Some(body)),
            )
            .await?;
            if response.status() != StatusCode::BAD_REQUEST || !extra {
                expect(response, "The server does not let this player be played on")?;
                return Ok(());
            }
            self.known.set(known - 1);
        }
    }

    async fn report(&self, mut report: Report) -> Result<()> {
        if !self.takes_buffered.get() {
            report.state.buffered_ms = None;
        }
        let path = format!("{}/reports", self.path());
        loop {
            let body = serde_json::to_value(&report)?;
            let call = self.server.call(Method::POST, &path, Some(body));
            let response = within(TIMEOUT, call).await?;
            if response.status() != StatusCode::BAD_REQUEST || report.state.buffered_ms.is_none() {
                expect(response, "The server did not take the report")?;
                return Ok(());
            }
            self.takes_buffered.set(false);
            report.state.buffered_ms = None;
        }
    }

    async fn unregister(&self) -> Result<()> {
        let path = self.path();
        let call = self.server.call(Method::DELETE, &path, None);
        within(Duration::from_secs(2), call).await?;
        Ok(())
    }
}

#[derive(Clone)]
pub struct ServerOutput(Rc<Device>);

impl ReceiverServer for ServerOutput {
    /// The events of the server, for as long as the connection holds.
    fn events(&self) -> LocalBoxStream<'static, Result<ServerEvent>> {
        let device = self.0.clone();
        // the server may be a newer one by now
        device.known.set(KNOWS_OUTPUT);
        device.takes_buffered.set(true);
        let open = async move {
            let response = device.connect().await?;
            let pieces = try_unfold(
                (response, EventReader::default()),
                |(mut response, mut reader)| async move {
                    Ok::<_, Error>(match response.chunk().await? {
                        Some(piece) => {
                            let events = reader.push(&piece);
                            Some((events, (response, reader)))
                        }
                        None => None,
                    })
                },
            );
            let events = pieces
                .map_ok(|events| futures_util::stream::iter(events.into_iter().map(Ok)))
                .try_flatten();
            let opened = ServerEvent {
                event: "open".into(),
                data: String::new(),
            };
            Ok::<_, Error>(futures_util::stream::iter([Ok(opened)]).chain(events))
        };
        open.try_flatten_stream().boxed_local()
    }

    fn register(&self) -> LocalBoxFuture<'static, Result<()>> {
        let device = self.0.clone();
        async move { device.register().await }.boxed_local()
    }

    fn unregister(&self) -> LocalBoxFuture<'static, Result<()>> {
        let device = self.0.clone();
        async move { device.unregister().await }.boxed_local()
    }

    fn report(&self, report: Report) -> LocalBoxFuture<'static, Result<()>> {
        let device = self.0.clone();
        async move { device.report(report).await }.boxed_local()
    }
}
