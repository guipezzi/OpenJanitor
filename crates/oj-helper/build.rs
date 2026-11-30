//! Gives `openjanitor-helper.exe` the same file details as the app (Tauri
//! writes the app's): the product's name and version, who made it, and what
//! it is. They show in the file's properties, and code signing needs the
//! name and version to match in every program of a release.

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    // The version comes from Cargo.toml, as the app's does.
    let mut resource = tauri_winres::WindowsResource::new();
    resource
        .set("ProductName", "OpenJanitor")
        .set("FileDescription", "OpenJanitor elevated helper")
        .set("InternalName", "openjanitor-helper")
        .set("OriginalFilename", "openjanitor-helper.exe")
        .set("CompanyName", "OpenJanitor contributors")
        .set(
            "LegalCopyright",
            "Copyright (C) 2026 OpenJanitor contributors. Licensed under the GPL-3.0-or-later.",
        );
    resource
        .compile()
        .expect("couldn't write the helper's file details");
}
