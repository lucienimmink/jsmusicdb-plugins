/**
 * teal.fm: keeps what you play in your own account of the Atmosphere, such as
 * a Bluesky account, where teal.fm reads it. Each play is a record of its own
 * on the server of the account (its PDS). See README.md.
 */
import { playKey, playView, toListen } from './records.js';

const TIMEOUT = 20_000;
const PLAYS = 'fm.teal.feed.play';
const STATUS = 'fm.teal.actor.status';
/** What plays now ends by itself, this long after it should have, at most. */
const STATUS_MIN = 30;
const STATUS_MAX = 10 * 60;
/** The errors of a session that ended. */
const ENDED = ['ExpiredToken', 'InvalidToken', 'AuthMissing'];

export function activate(host) {
  const read = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      signal: AbortSignal.any([host.signal, AbortSignal.timeout(TIMEOUT)]),
    });
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    throw Object.assign(
      new Error(answer.message || `The server answered ${response.status}`),
      { status: response.status, type: answer.error },
    );
  };
  const xrpc = (pds, method, { token, query, json } = {}) =>
    read(
      `${pds}/xrpc/${method}${query ? `?${new URLSearchParams(query)}` : ''}`,
      {
        method: json || !query ? 'POST' : 'GET',
        headers: {
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(json && { 'Content-Type': 'application/json' }),
        },
        ...(json && { body: JSON.stringify(json) }),
      },
    );

  /** The id of an account, and the server that has it. */
  const find = async handle => {
    let did = handle;
    if (!handle.startsWith('did:')) {
      try {
        ({ did } = await xrpc(
          'https://public.api.bsky.app',
          'com.atproto.identity.resolveHandle',
          { query: { handle } },
        ));
      } catch (error) {
        if (error.status !== 400) throw error;
        throw new Error(`There is no account ${handle}.`);
      }
    }
    const { service = [] } = await read(
      did.startsWith('did:web:')
        ? `https://${did.slice('did:web:'.length)}/.well-known/did.json`
        : `https://plc.directory/${did}`,
    );
    const pds = service.find(({ id }) => id.endsWith('#atproto_pds'));
    if (!pds) throw new Error(`The account ${handle} has no server.`);
    return { did, pds: new URL(pds.serviceEndpoint).origin };
  };

  const renew = async current => {
    try {
      const { accessJwt, refreshJwt } = await xrpc(
        current.pds,
        'com.atproto.server.refreshSession',
        { token: current.refreshJwt },
      );
      return { ...current, accessJwt, refreshJwt };
    } catch (error) {
      if (![400, 401].includes(error.status)) throw error;
      // not about the play: it waits until then
      throw new Error('The teal.fm account has to be linked again.');
    }
  };

  /** Makes a call for the account, with a new token when the old one ended. */
  const call = async (account, method, options) => {
    const { data } = account;
    const send = token => xrpc(data.pds, method, { ...options, token });
    try {
      return await send(data.accessJwt);
    } catch (error) {
      if (!ENDED.includes(error.type)) throw error;
      const renewed = await account.update(current =>
        // another call or tab may have done so already
        current.accessJwt !== data.accessJwt ? current : renew(current),
      );
      return send(renewed.accessJwt);
    }
  };

  // a record that is there already is written again, not added twice
  const put = (account, collection, rkey, record) =>
    call(account, 'com.atproto.repo.putRecord', {
      json: {
        repo: account.data.did,
        collection,
        rkey,
        record: { $type: collection, ...record },
      },
    });

  const agent = `jsmusicdb/${host.apiVersion}`;

  host.scrobbling.define({
    link: {
      description:
        'teal.fm uses your Bluesky account, or another one of the Atmosphere. Make an app password for JSMusicDB, and do not use your own password.',
      page: {
        title: 'Make an app password on Bluesky',
        url: 'https://bsky.app/settings/app-passwords',
      },
      fields: [
        { key: 'handle', label: 'Handle', autocomplete: 'username' },
        { key: 'password', label: 'App password', type: 'password' },
      ],
      async check(values) {
        const handle = values.handle.trim().replace(/^@/, '').toLowerCase();
        const { did, pds } = await find(handle);
        try {
          const session = await xrpc(pds, 'com.atproto.server.createSession', {
            json: { identifier: did, password: values.password.trim() },
          });
          const { accessJwt, refreshJwt } = session;
          return {
            user: session.handle ?? handle,
            data: { did, pds, accessJwt, refreshJwt },
          };
        } catch (error) {
          if (error.type === 'AuthFactorTokenRequired') {
            throw new Error('Use an app password, not your own password.');
          }
          if (error.status !== 401) throw error;
          throw new Error('That handle and app password do not match.');
        }
      },
    },

    async scrobble(plays, account) {
      for (const { track, scrobbledAt } of plays) {
        try {
          await put(account, PLAYS, await playKey(track, scrobbledAt), {
            ...playView(track, agent),
            playedTime: new Date(scrobbledAt * 1000).toISOString(),
          });
        } catch (error) {
          // about the record itself: it stays when it is sent again
          if (error.type === 'InvalidRequest') error.refused = true;
          throw error;
        }
      }
    },

    async nowPlaying(track, account) {
      const now = Date.now();
      const lasts = Math.min(
        Math.max(track.duration || STATUS_MAX, STATUS_MIN),
        STATUS_MAX,
      );
      await put(account, STATUS, 'self', {
        time: new Date(now).toISOString(),
        expiry: new Date(now + lasts * 1000).toISOString(),
        item: playView(track, agent),
      });
    },

    async recent(limit, account) {
      const { records = [] } = await call(
        account,
        'com.atproto.repo.listRecords',
        {
          query: {
            repo: account.data.did,
            collection: PLAYS,
            limit: String(Math.min(limit, 100)),
          },
        },
      );
      return records.map(({ value }) => toListen(value));
    },
  });
}
