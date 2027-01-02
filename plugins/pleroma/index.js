/**
 * Pleroma: shows what you play on your profile on a server of the fediverse.
 * See README.md.
 */
const TIMEOUT = 20_000;
/** Shows the code in the page, instead of going to another one with it. */
const SHOW_CODE = 'urn:ietf:wg:oauth:2.0:oob';
const SCOPES = 'read write';
/**
 * Pleroma gives a play the time it is sent, whenever it was: one that waited
 * longer than an hour would be at a wrong time.
 */
const MAX_AGE = 60 * 60;
/** Answers about the play itself, which stay when it is sent again. */
const REFUSED = [400, 422];

const serverOf = text => {
  const address = text.trim();
  try {
    return new URL(
      /^https?:\/\//i.test(address) ? address : `https://${address}`,
    ).origin;
  } catch {
    throw new Error('That is not the address of a server.');
  }
};

/** Pleroma answers names as HTML. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text = '') =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

export function activate(host) {
  const request = async (url, { token, form, json } = {}) => {
    const response = await fetch(url, {
      method: form || json ? 'POST' : 'GET',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(json && { 'Content-Type': 'application/json' }),
      },
      ...((form || json) && {
        body: json ? JSON.stringify(json) : new URLSearchParams(form),
      }),
      signal: AbortSignal.any([host.signal, AbortSignal.timeout(TIMEOUT)]),
    });
    if (response.ok) return response.json();
    throw Object.assign(new Error(`Pleroma answered ${response.status}`), {
      status: response.status,
    });
  };

  const tokenData = (data, answer) => ({
    ...data,
    token: answer.access_token,
    ...(answer.refresh_token && { refreshToken: answer.refresh_token }),
  });

  const renew = async current => {
    try {
      const answer = await request(`${current.server}/oauth/token`, {
        form: {
          grant_type: 'refresh_token',
          refresh_token: current.refreshToken,
          client_id: current.clientId,
          client_secret: current.clientSecret,
        },
      });
      return tokenData(current, answer);
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      // not about the play: it waits until then
      throw new Error('The Pleroma account has to be linked again.');
    }
  };

  /** Makes a call for the account, with a new token when the old one ended. */
  const call = async (account, path, options) => {
    const { data } = account;
    const send = token =>
      request(`${data.server}${path}`, { ...options, token });
    try {
      return await send(data.token);
    } catch (error) {
      if (![401, 403].includes(error.status) || !data.refreshToken) throw error;
      const renewed = await account.update(current =>
        // another call or tab may have done so already
        current.token !== data.token ? current : renew(current),
      );
      return send(renewed.token);
    }
  };

  const allow = (server, { client_id, client_secret }) => ({
    description:
      'Allow JSMusicDB on your server, in the page that opens. It then shows a code: fill that in here.',
    page: {
      title: `Allow JSMusicDB on ${new URL(server).host}`,
      url: `${server}/oauth/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id,
        redirect_uri: SHOW_CODE,
        scope: SCOPES,
      })}`,
    },
    fields: [{ key: 'code', label: 'Code' }],
    async check({ code }) {
      let answer;
      try {
        answer = await request(`${server}/oauth/token`, {
          form: {
            grant_type: 'authorization_code',
            code: code.trim(),
            client_id,
            client_secret,
            redirect_uri: SHOW_CODE,
          },
        });
      } catch (error) {
        if (!error.status || error.status >= 500) throw error;
        throw new Error('Your server does not take this code.');
      }
      const { username } = await request(
        `${server}/api/v1/accounts/verify_credentials`,
        { token: answer.access_token },
      );
      return {
        user: `${username}@${new URL(server).host}`,
        data: tokenData(
          {
            server,
            username,
            clientId: client_id,
            clientSecret: client_secret,
          },
          answer,
        ),
      };
    },
  });

  host.scrobbling.define({
    maxAge: MAX_AGE,

    link: {
      description:
        'Fill in the address of your Pleroma server. Mastodon, Akkoma and others do not take scrobbles.',
      fields: [{ key: 'server', label: 'Server', autocomplete: 'url' }],
      submit: 'Continue',
      async check(values) {
        const server = serverOf(values.server);
        const app = await request(`${server}/api/v1/apps`, {
          form: {
            client_name: 'JSMusicDB',
            redirect_uris: SHOW_CODE,
            scopes: SCOPES,
          },
        });
        return { next: allow(server, app) };
      },
    },

    async scrobble(plays, account) {
      for (const { track } of plays) {
        try {
          await call(account, '/api/v1/pleroma/scrobble', {
            json: {
              artist: track.artist,
              title: track.title,
              ...(track.album && { album: track.album }),
              ...(track.duration && {
                length: Math.round(track.duration * 1000),
              }),
            },
          });
        } catch (error) {
          if (REFUSED.includes(error.status)) error.refused = true;
          throw error;
        }
      }
    },

    async recent(limit, account) {
      const listens = await call(
        account,
        `/api/v1/pleroma/accounts/${encodeURIComponent(account.data.username)}/scrobbles?limit=${limit}`,
      );
      return listens.slice(0, limit).map(listen => ({
        artist: decode(listen.artist),
        title: decode(listen.title),
        album: decode(listen.album ?? ''),
        listenedAt: Math.floor(Date.parse(listen.created_at) / 1000),
      }));
    },
  });
}
