mod common;

use common::run;
use jsmusicdb_player::autostart::{Environment, launch_agent, systemd_unit, windows_command};
use jsmusicdb_player::lock::lock;
use jsmusicdb_player::system::mpv_missing;

#[test]
fn runs_once_for_each_settings_file() {
    run(async {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("config.json");
        let first = lock(&file).await.unwrap();
        for _ in 0..3 {
            let error = lock(&file).await.err().unwrap();
            assert!(error.message.contains("runs already"), "{error}");
        }
        let other = lock(&folder.path().join("other.json")).await.unwrap();
        other.release().await;
        first.release().await;
        lock(&file).await.unwrap().release().await;
    });
}

#[test]
fn starts_with_the_computer_from_a_folder_with_any_name() {
    let env = Environment::from([("PATH".into(), "/bin".into())]);
    let unit = systemd_unit("/home/a b/100% \"$x\"/player", &env);
    let wanted = "ExecStart=\"/home/a b/100%% \\\"$$x\\\"/player\"\n";
    assert!(unit.contains(wanted), "{unit}");
    let wanted = "Environment=\"PATH=/bin\"\nRestart=on-failure\n";
    assert!(unit.contains(wanted), "{unit}");
    let agent = launch_agent("/Users/a&b/player", &env, "/log");
    assert!(agent.contains("<string>/Users/a&amp;b/player</string>"));
    assert!(agent.contains("<key>PATH</key>\n    <string>/bin</string>"));
    assert_eq!(
        windows_command(r"C:\My music\player.exe"),
        r#"cmd /c start "JSMusicDB player" /min "C:\My music\player.exe""#
    );
}

#[test]
fn says_how_to_get_mpv_on_each_system() {
    assert!(mpv_missing("macos").contains("brew install mpv"));
    assert!(mpv_missing("linux").contains("apt install mpv"));
    assert!(mpv_missing("windows").contains("next to the program"));
}
