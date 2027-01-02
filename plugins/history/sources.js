import { SOURCE_NAME } from './model.js';

/** The linked accounts history can be read from, Last.fm first. */
export const linkedSources = async host => {
  const sources = await Promise.all(
    Object.keys(SOURCE_NAME).map(async kind => {
      if (!host.accounts.linked.includes(kind)) return undefined;
      // a build of the app without a Last.fm key cannot read it
      if (kind === 'lastfm' && !host.lastfm.available) return undefined;
      const user = await host.accounts.user(kind).catch(() => undefined);
      return user ? { kind, user } : undefined;
    }),
  );
  return sources.filter(Boolean);
};

/** The source chosen in the settings when it is linked, else the first. */
export const pickSource = (sources, preferred) =>
  sources.find(({ kind }) => kind === preferred) ?? sources[0];
