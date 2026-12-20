/**
 * The name of one of the plugin's elements, such as `starter-page-1-4-0`. It
 * starts with the plugin's id, as the app asks. An update loads the new
 * version without a reload, and the browser keeps an element once defined: a
 * name per version lets the new one show at once.
 */
export const elementName = ({ plugin }, name) =>
  `${plugin.id}-${name}-${plugin.version
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
