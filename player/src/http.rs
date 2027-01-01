use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use reqwest::{Client, Response};
use rustls::{ClientConfig, RootCertStore};

use crate::error::{Error, Result};
use crate::system::VERSION;

/// The certificates come along: not every system that plays music has them.
pub fn client() -> Result<Client> {
    let roots = RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let tls = ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|error| Error::new(format!("{error}.")))?
        .with_root_certificates(roots)
        .with_no_client_auth();
    Ok(Client::builder()
        .tls_backend_preconfigured(tls)
        .user_agent(format!("jsmusicdb-player/{VERSION}"))
        .no_proxy()
        .connect_timeout(Duration::from_secs(10))
        // a connection that is gone without a word: the event stream has no
        // other limit
        .read_timeout(Duration::from_secs(300))
        .build()?)
}

/// The work, unless it takes too long.
pub async fn within<T>(limit: Duration, work: impl Future<Output = Result<T>>) -> Result<T> {
    tokio::time::timeout(limit, work)
        .await
        .unwrap_or_else(|_| Err(Error::new("The server does not answer in time.")))
}

/// The response, unless it is an error.
pub fn expect(response: Response, what: &str) -> Result<Response> {
    if response.status().is_success() {
        return Ok(response);
    }
    Err(Error::new(format!(
        "{what} ({}).",
        response.status().as_u16()
    )))
}
