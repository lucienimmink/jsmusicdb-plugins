mod common;

use common::run;
use jsmusicdb_player::autostart::{
    Environment, desktop_entry, launch_agent, systemd_unit, windows_command,
};
use jsmusicdb_player::lock::{SHOW, STOP, lock, lock_and_hear, say, window_lock};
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
fn hears_what_others_say_to_it() {
    run(async {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("config.json");
        assert!(!say(&file, STOP).await, "nobody there");
        let (to, mut heard) = tokio::sync::mpsc::unbounded_channel();
        let hear = move |word: &str| {
            if !word.is_empty() {
                to.send(word.to_owned()).unwrap();
            }
        };
        let player = lock_and_hear(&file, hear).await.unwrap();
        // the window is another one
        let window = lock(&window_lock(&file)).await.unwrap();
        for word in ["", STOP, "", SHOW] {
            assert!(say(&file, word).await);
        }
        let mut words = [heard.recv().await.unwrap(), heard.recv().await.unwrap()];
        words.sort();
        assert_eq!(words, [SHOW, STOP]);
        window.release().await;
        player.release().await;
        assert!(!say(&file, "").await);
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
    let agent = launch_agent("/Users/a&b/player", &[], &env, "/log");
    assert!(agent.contains("<string>/Users/a&amp;b/player</string>"));
    assert!(agent.contains("<key>PATH</key>\n    <string>/bin</string>"));
    let agent = launch_agent("/player", &["window", "--tray"], &env, "/log");
    let wanted = "<string>/player</string>\n    <string>window</string>";
    assert!(agent.contains(wanted), "{agent}");
    let entry = desktop_entry("/home/a b/50%/$x", &["window"], Some("/c.json"));
    let wanted = r#"Exec=env "JSMUSICDB_PLAYER_CONFIG=/c.json" "/home/a b/50%%/\\$x" window"#;
    assert!(entry.contains(wanted), "{entry}");
    assert_eq!(
        windows_command(r"C:\My music\player.exe"),
        r#"cmd /c start "JSMusicDB player" /min "C:\My music\player.exe""#
    );
}

#[cfg(windows)]
#[test]
fn makes_a_shortcut_that_opens_the_window() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("menu").join("JSMusicDB player.lnk");
    let program = std::env::current_exe().unwrap();
    // the second time, it is there already
    for _ in 0..2 {
        jsmusicdb_player::autostart::save_shortcut(&file, &program).unwrap();
    }
    let data = std::fs::read(&file).unwrap();
    let has = |text: &str| {
        let text: Vec<u8> = text.encode_utf16().flat_map(u16::to_le_bytes).collect();
        data.windows(text.len()).any(|part| part == text)
    };
    assert!(has("window"), "its argument");
    assert!(has(&program.file_name().unwrap().to_string_lossy()));
}

/// Windows does not let a folder be touched, and has no such icons.
#[cfg(unix)]
#[test]
fn puts_its_icon_with_those_of_the_desktop_and_takes_it_away() {
    use std::time::{Duration, SystemTime};

    use jsmusicdb_player::autostart::{add_icon, remove_icon};

    let icons = tempfile::tempdir().unwrap();
    let theme = icons.path().join("hicolor");
    let icon = theme.join("192x192/apps/JSMusicDB.png");
    std::fs::create_dir_all(icon.parent().unwrap()).unwrap();
    let before = SystemTime::now() - Duration::from_secs(60);
    std::fs::File::open(&theme)
        .unwrap()
        .set_modified(before)
        .unwrap();
    add_icon(icons.path()).unwrap();
    assert!(std::fs::read(&icon).unwrap().starts_with(b"\x89PNG"));
    let changed = std::fs::metadata(&theme).unwrap().modified().unwrap();
    assert!(changed > before + Duration::from_secs(30));
    remove_icon(icons.path()).unwrap();
    assert!(!icon.exists());
}

#[test]
fn says_how_to_get_mpv_on_each_system() {
    assert!(mpv_missing("macos").contains("brew install mpv"));
    assert!(mpv_missing("linux").contains("apt install mpv"));
    assert!(mpv_missing("windows").contains("next to the program"));
}
