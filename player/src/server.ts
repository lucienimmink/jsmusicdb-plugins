import { parseCollection, type Track } from './collection.ts';
import type { Account } from './config.ts';
import type { ReceiverServer } from './receiver.ts';
import { readEvents, type ServerEvent } from './sse.ts';
import { type OutputState, PlayerError, type Report } from './types.ts';

export interface Tokens {
  jwt: string;
  refreshToken: string;
}

const TIMEOUT_MS = 10_000;
const COLLECTION_TIMEOUT_MS = 60_000;

/** Signs in: the name and password go encrypted with the server's key. */
export async function signIn(
  server: string,
  name: string,
  password: string,
): Promise<Tokens> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const keyResponse = await fetch(`${server}/public-key`, { signal });
  if (!keyResponse.ok)
    throw new Error(
      `${server} does not answer as a node-mp3stream server (${keyResponse.status}).`,
    );
  const algorithm = { name: 'RSA-OAEP', hash: 'SHA-512' };
  const key = await crypto.subtle.importKey(
    'jwk',
    (await keyResponse.json()) as Record<string, unknown>,
    algorithm,
    false,
    ['encrypt'],
  );
  const encrypted = await crypto.subtle.encrypt(
    algorithm,
    key,
    new TextEncoder().encode(JSON.stringify({ name, password })),
  );
  const response = await fetch(`${server}/authenticate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      encryptedPayload: Buffer.from(encrypted).toString('base64'),
    }),
    signal,
  });
  if (response.status === 401)
    throw new Error('The name or password is not right.');
  if (!response.ok) throw new Error(`Unable to sign in (${response.status}).`);
  const { jwt, refreshToken } = (await response.json()) as Tokens;
  return { jwt, refreshToken };
}

/** The server no longer knows this player: only signing in again helps. */
export class SignedOutError extends Error {
  constructor() {
    super('Signed out by the server. Run the setup again.');
    this.name = 'SignedOutError';
  }
}

export class Server {
  readonly #account: Account;
  readonly #save: (account: Account) => Promise<void>;
  #refreshing: Promise<void> | undefined;

  constructor(account: Account, save: (account: Account) => Promise<void>) {
    this.#account = account;
    this.#save = save;
  }

  async #refresh(): Promise<void> {
    const response = await fetch(`${this.#account.server}/refresh-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: this.#account.refreshToken }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 400 || response.status === 401)
      throw new SignedOutError();
    if (!response.ok)
      throw new Error(`Unable to refresh the sign-in (${response.status}).`);
    const { jwt, refreshToken } = (await response.json()) as Tokens;
    this.#account.jwt = jwt;
    this.#account.refreshToken = refreshToken;
    // the old refresh token is spent: without the new one it is signed out
    await this.#save(this.#account);
  }

  /** A call as this account, with a new token when the old one is over. */
  async #fetch(
    path: string,
    init: RequestInit = {},
    signal: AbortSignal = AbortSignal.timeout(TIMEOUT_MS),
  ): Promise<Response> {
    const call = (jwt: string) => {
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${jwt}`);
      if (init.body) headers.set('Content-Type', 'application/json');
      return fetch(this.#account.server + path, { ...init, headers, signal });
    };
    const { jwt } = this.#account;
    const response = await call(jwt);
    if (response.status !== 401) return response;
    await response.body?.cancel();
    if (this.#account.jwt === jwt) {
      this.#refreshing ??= this.#refresh().finally(
        () => (this.#refreshing = undefined),
      );
      await this.#refreshing;
    }
    return call(this.#account.jwt);
  }

  /** The server as one device of this player sees it. */
  output(
    { clientId, name }: { clientId: string; name: string },
    /** How the device is used now. */
    state: () => OutputState,
  ): ReceiverServer {
    // an older server refuses what it does not know: `output` is from 8.10.0,
    // `sound` from 8.9.0
    let known = 2;
    // `bufferedMs` is from 9.1.0
    let takesBuffered = true;
    return {
      events: signal => {
        // the server may be a newer one by now
        known = 2;
        takesBuffered = true;
        return this.#events(clientId, signal);
      },
      register: async () => {
        for (;;) {
          const output = state();
          const extra = {
            // the app may set the sound of a shared device
            ...(known > 0 && output.mode === 'shared' && { sound: true }),
            ...(known > 1 && { output }),
          };
          if (await this.#register(clientId, name, extra)) return;
          known--;
        }
      },
      unregister: () => this.#unregister(clientId),
      report: async ({ state: { bufferedMs, ...state }, ...rest }) => {
        const older = { ...rest, state };
        if (bufferedMs !== undefined && takesBuffered) {
          const report = { ...rest, state: { ...state, bufferedMs } };
          if (await this.#report(clientId, report)) return;
          takesBuffered = false;
        }
        await this.#report(clientId, older);
      },
    };
  }

  /** The events of the server, for as long as the connection holds. */
  async *#events(
    clientId: string,
    signal: AbortSignal,
  ): AsyncGenerator<ServerEvent, void, undefined> {
    const response = await this.#fetch(
      `/stream?clientId=${clientId}`,
      { headers: { Accept: 'text/event-stream' } },
      signal,
    );
    if (response.status === 401 || response.status === 403)
      throw new SignedOutError();
    if (!response.ok || !response.body)
      throw new Error(
        `The server refused the event stream (${response.status}).`,
      );
    yield { event: 'open', data: '' };
    yield* readEvents(response.body);
  }

  async #expect(response: Response, what: string): Promise<Response> {
    if (response.ok) return response;
    await response.body?.cancel();
    throw new Error(`${what} (${response.status}).`);
  }

  /**
   * Lets the account's devices play here; again every 20 seconds, to stay.
   * False when the server refuses `extra`.
   */
  async #register(
    clientId: string,
    name: string,
    extra: { sound?: boolean; output?: OutputState },
  ): Promise<boolean> {
    const response = await this.#fetch(`/api/playback/clients/${clientId}`, {
      method: 'PUT',
      body: JSON.stringify({ name, kind: 'computer', ...extra }),
    });
    if (response.status === 400 && Object.keys(extra).length) {
      await response.body?.cancel();
      return false;
    }
    await this.#expect(
      response,
      'The server does not let this player be played on',
    );
    return true;
  }

  async #unregister(clientId: string): Promise<void> {
    await this.#fetch(
      `/api/playback/clients/${clientId}`,
      { method: 'DELETE' },
      AbortSignal.timeout(2000),
    );
  }

  /** False when the server refuses `bufferedMs`. */
  async #report(clientId: string, report: Report): Promise<boolean> {
    const response = await this.#fetch(
      `/api/playback/clients/${clientId}/reports`,
      {
        method: 'POST',
        body: JSON.stringify(report),
      },
    );
    if (response.status === 400 && report.state.bufferedMs !== undefined) {
      await response.body?.cancel();
      return false;
    }
    await this.#expect(response, 'The server did not take the report');
    return true;
  }

  async collection(): Promise<Map<string, Track>> {
    const response = await this.#fetch(
      '/data/node-music.v2.json',
      {},
      AbortSignal.timeout(COLLECTION_TIMEOUT_MS),
    );
    await this.#expect(response, 'Unable to read the collection');
    return parseCollection(await response.json());
  }

  /** A URL that plays the file, for a while, without signing in. */
  async mediaUrl(path: string): Promise<string> {
    const response = await this.#fetch('/api/media', {
      method: 'POST',
      // a renderer's URL lives on while it is read; a browser's is over after 15 minutes
      body: JSON.stringify({ path, purpose: 'renderer' }),
    });
    if (response.status === 404)
      throw new PlayerError(
        'MEDIA_NOT_FOUND',
        'The file is not on the server.',
      );
    await this.#expect(response, 'The server gave no address for the file');
    const { url } = (await response.json()) as { url: string };
    // at the address that works for this player: only the path is the server's
    return new URL(new URL(url).pathname, this.#account.server).href;
  }
}
