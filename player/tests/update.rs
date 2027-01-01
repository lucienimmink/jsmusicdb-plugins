mod common;

use std::cell::{Cell, RefCell};
use std::fs;
use std::path::Path;
use std::time::Duration;

use common::run;
use jsmusicdb_player::error::Error;
use jsmusicdb_player::update::{
    AutoUpdateOptions, auto_update, clean_up, is_newer, parse_release, replace_files,
};
use tokio_util::sync::CancellationToken;

/// Writes the files, and the folders they are in.
fn write(folder: &Path, files: &[(&str, &str)]) {
    for (name, text) in files {
        let file = folder.join(name);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
}

fn read(folder: &Path, name: &str) -> String {
    fs::read_to_string(folder.join(name)).unwrap()
}

fn names(folder: &Path) -> Vec<String> {
    let mut names: Vec<_> = fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

#[test]
fn knows_which_version_is_newer() {
    assert!(is_newer("0.10.0", "0.9.9"));
    assert!(is_newer("1.0.0", "0.99.0"));
    assert!(!is_newer("0.3.0", "0.3.0"));
    assert!(!is_newer("0.3.0", "0.3.1"));
    assert!(parse_release(br#"{"version":"1.0.0","files":{}}"#).is_ok());
    assert!(parse_release(br#"{"version":"../1.0.0","files":{}}"#).is_err());
    assert!(parse_release(b"null").is_err());
}

#[test]
fn replaces_the_files_and_leaves_what_is_not_its_own() {
    let folder = tempfile::tempdir().unwrap();
    let [from, to, old] = ["from", "to", "old"].map(|name| folder.path().join(name));
    write(
        &from,
        &[("player", "new"), ("mpv/mpv.exe", "new"), ("extra", "new")],
    );
    write(
        &to,
        &[("player", "old"), ("mpv/mpv.exe", "old"), ("mine", "mine")],
    );
    replace_files(&from, &to, &old, Path::new("player")).unwrap();
    assert_eq!(read(&to, "player"), "new");
    assert_eq!(read(&to, "mpv/mpv.exe"), "new");
    assert_eq!(read(&to, "extra"), "new");
    assert_eq!(read(&to, "mine"), "mine");
}

#[test]
fn puts_every_file_back_when_one_cannot_be_replaced() {
    let folder = tempfile::tempdir().unwrap();
    let [from, to, old] = ["from", "to", "old"].map(|name| folder.path().join(name));
    write(&from, &[("a", "new"), ("added", "new"), ("player", "new")]);
    // a folder where the program should come
    write(&to, &[("a", "old"), ("player/x", "old")]);
    write(&old, &[("player/y", "")]);
    assert!(replace_files(&from, &to, &old, Path::new("player")).is_err());
    assert_eq!(read(&to, "a"), "old");
    assert_eq!(read(&to, "player/x"), "old");
    assert_eq!(names(&to), ["a", "player"]);
}

#[test]
fn cleans_up_after_an_update_but_not_one_that_is_busy() {
    run(async {
        let folder = tempfile::tempdir().unwrap();
        let folder = folder.path();
        write(
            folder,
            &[
                (".update-done/old/player", ""),
                (".update-busy/download", ""),
                ("player", ""),
            ],
        );
        clean_up(folder).await;
        assert_eq!(names(folder), [".update-busy", "player"]);
    });
}

/// A script is no program on Windows.
#[cfg(unix)]
#[test]
fn installs_a_newer_version_unless_it_is_damaged_or_not_what_it_says() {
    use std::ffi::OsStr;
    use std::os::unix::fs::PermissionsExt;
    use std::rc::Rc;

    use jsmusicdb_player::update::{find_update, hex, install, newest, package_name};
    use sha2::{Digest, Sha256};

    run(async {
        let folder = tempfile::tempdir().unwrap();
        let folder = folder.path();
        let name = package_name();
        let file = format!("{name}.tar.gz");
        let make = |says: &str| {
            let player = format!("{name}/player");
            write(folder, &[(&player, &format!("#!/bin/sh\necho {says}\n"))]);
            let mode = fs::Permissions::from_mode(0o755);
            fs::set_permissions(folder.join(player), mode).unwrap();
            let packed = std::process::Command::new("tar")
                .args(["-czf", &file, &name])
                .current_dir(folder)
                .status();
            assert!(packed.unwrap().success());
            fs::read(folder.join(&file)).unwrap()
        };
        let sha256 = |data: &[u8]| hex(&Sha256::digest(data));
        let data = Rc::new(RefCell::new(make("1.2.0")));
        let release = serde_json::json!({
            "version": "1.2.0",
            "files": { file.as_str(): sha256(&data.borrow()) },
        });
        let releases = {
            let (data, at) = (data.clone(), format!("/player@1.2.0/{file}"));
            common::serve(move |request| match request.path {
                path if path == format!("/player/{}", newest()) => {
                    (200, release.to_string().into())
                }
                path if path == at => (200, data.borrow().clone()),
                _ => (404, Vec::new()),
            })
            .await
        };
        let here = folder.join("here");
        write(&here, &[("player", "old")]);
        assert_eq!(find_update("1.2.0", &releases).await.unwrap(), None);
        let mut release = find_update("1.1.0", &releases).await.unwrap().unwrap();
        let player = OsStr::new("player");

        data.borrow_mut().push(b'x');
        let error = install(&release, &here, player, &releases).await;
        assert!(error.unwrap_err().message.contains("damaged"));
        *data.borrow_mut() = make("1.0.0");
        release.files.insert(file.clone(), sha256(&data.borrow()));
        let error = install(&release, &here, player, &releases).await;
        assert!(error.unwrap_err().message.contains("is version 1.0.0"));
        assert_eq!(read(&here, "player"), "old");

        *data.borrow_mut() = make("1.2.0");
        release.files.insert(file.clone(), sha256(&data.borrow()));
        install(&release, &here, player, &releases).await.unwrap();
        assert!(read(&here, "player").contains("1.2.0"));
        assert_eq!(names(&here), ["player"]);
    });
}

#[test]
fn starts_the_new_version_only_when_nothing_has_played_for_a_while() {
    run(async {
        let messages = RefCell::new(Vec::new());
        let (tries, looks) = (Cell::new(0), Cell::new(0));
        let ready = auto_update(
            CancellationToken::new(),
            AutoUpdateOptions {
                update: async || {
                    tries.set(tries.get() + 1);
                    if tries.get() < 3 {
                        return Err(Error::new("No network."));
                    }
                    Ok(Some("9.0.0".into()))
                },
                busy: || {
                    looks.set(looks.get() + 1);
                    looks.get() < 5
                },
                log: |message: &str| messages.borrow_mut().push(message.to_owned()),
                every: Duration::from_millis(1),
                idle: Duration::from_millis(3),
                look: Duration::from_millis(1),
            },
        )
        .await;
        assert!(ready);
        // four looks at which something played, and three after the last of those
        assert_eq!(looks.get(), 7);
        // the same error once
        let messages = messages.into_inner();
        assert_eq!(messages.len(), 2);
        assert!(messages[1].contains("Version 9.0.0"));
    });
}

#[test]
fn stops_looking_when_the_player_stops() {
    run(async {
        let stop = CancellationToken::new();
        let waiting = auto_update(
            stop.clone(),
            AutoUpdateOptions {
                update: async || Ok(None),
                busy: || false,
                log: |_: &str| {},
                every: Duration::from_secs(3600),
                idle: Duration::from_secs(3600),
                look: Duration::from_secs(1),
            },
        );
        let (ready, ()) = tokio::join!(waiting, async { stop.cancel() });
        assert!(!ready);
    });
}
