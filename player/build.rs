//! The icon of JSMusicDB for the program on Windows, and what the system says
//! of it. The icon comes from public/assets/icons in the JSMusicDB repository.

fn main() {
    println!("cargo::rerun-if-changed=build.rs");
    println!("cargo::rerun-if-changed=assets/icon.ico");
    #[cfg(windows)]
    winresource::WindowsResource::new()
        .set_icon("assets/icon.ico")
        .set("ProductName", "JSMusicDB player")
        .set("FileDescription", "JSMusicDB player")
        .compile()
        .expect("the icon goes into the program");
}
