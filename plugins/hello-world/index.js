/**
 * Hello world: the smallest plugin there is.
 *
 * Its switch is declared in plugin.json under contributes.settings, so
 * JSMusicDB draws it in Preferences › Plugins without any code here.
 * The app only needs this module to export activate().
 */
export function activate(host) {
  // Nothing to do yet. To use the switch, read it and follow its changes:
  //
  //   const on = host.settings.get('example');
  //   host.settings.on('change', ({ key, value }) => { … });
  //
  // Listeners added through host stop by themselves when the plugin is
  // turned off, so there is nothing to clean up.
  console.info(`${host.plugin.name} ${host.plugin.version} is active`);
}
