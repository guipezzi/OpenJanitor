//! Settings > About (D36): the version, the license, and where to read the
//! source code and the third-party licenses. Only fixed addresses and the
//! bundled notices file can be opened; the UI never sends a URL or a path.

use std::path::PathBuf;
use std::process::Command;

use oj_safety::{Mode, SystemPaths};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

const REPOSITORY: &str = "https://github.com/guipezzi/OpenJanitor";
const LICENSE: &str = "https://github.com/guipezzi/OpenJanitor/blob/main/LICENSE";
/// Shipped next to the app by the installer (`tauri.release.conf.json`).
const NOTICES: &str = "THIRD-PARTY-NOTICES.txt";

#[derive(Debug, Serialize)]
pub struct AboutInfo {
    version: String,
    license: &'static str,
    /// Test mode: nothing is deleted or moved.
    mode: Mode,
    /// Whether the third-party licenses file is there (it comes with the
    /// installed app, not with development builds).
    notices: bool,
}

/// What the About section can open.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AboutLink {
    Repository,
    License,
    Notices,
}

fn notices(app: &AppHandle) -> Option<PathBuf> {
    let path = app.path().resource_dir().ok()?.join(NOTICES);
    path.is_file().then_some(path)
}

#[tauri::command]
pub fn about_info(app: AppHandle) -> AboutInfo {
    AboutInfo {
        version: app.package_info().version.to_string(),
        license: "GPL-3.0-or-later",
        mode: Mode::from_env(),
        notices: notices(&app).is_some(),
    }
}

/// Opens a web page in the default browser, or the notices file in the
/// default text editor, through File Explorer.
#[tauri::command]
pub fn open_about(app: AppHandle, link: AboutLink) -> Result<(), String> {
    let target = match link {
        AboutLink::Repository => REPOSITORY.into(),
        AboutLink::License => LICENSE.into(),
        AboutLink::Notices => notices(&app)
            .ok_or("The third-party licenses come with the installed app.")?
            .into_os_string(),
    };
    let windows = SystemPaths::discover().map_err(|e| e.to_string())?.windows;
    Command::new(windows.join("explorer.exe"))
        .arg(target)
        .spawn()
        .map_err(|e| format!("Couldn't open it: {e}"))?;
    Ok(())
}
