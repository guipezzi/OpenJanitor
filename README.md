# OpenJanitor

A free, open source disk cleaner for Windows. No paywalls, no telemetry.

> **Status:** the first pre-release, [v0.1.0](https://github.com/guipezzi/OpenJanitor/releases/tag/v0.1.0), is out. The app scans and cleans temporary files, caches, crash reports, and the Recycle Bin, with quarantine, a Protected list, and a history of everything it did.

OpenJanitor finds temporary, obsolete, and unnecessary files and helps you reclaim disk space **safely**:

- **Scanning never deletes anything.** You review every finding before anything is removed.
- **Every finding explains itself:** which rule found it, why, and how risky it is.
- **A hard deny list** protects Windows, your personal folders, and your credentials. No rule can override it.
- **Quarantine** keeps removed items restorable for a while before they're gone for good.
- **In English and Brazilian Portuguese,** following Windows' display language. You can change it in Settings.

The full design lives in [PLANNING.md](PLANNING.md).

## Installing

Download `OpenJanitor_<version>_x64-setup.exe` from the [releases](https://github.com/guipezzi/OpenJanitor/releases). It needs Windows 10 (22H2) or 11, 64-bit. Each release lists the installer's SHA-256 checksum.

- **It installs for all users, in Program Files**, so Windows asks for administrator permission once. This keeps the part that cleans Windows' own folders (`openjanitor-helper.exe`) where other programs can't replace it.
- **The first releases aren't signed yet.** SmartScreen may say "Windows protected your PC": choose **More info**, then **Run anyway**. When OpenJanitor cleans files that need administrator rights, Windows' prompt names an *unknown publisher* for the same reason.
- **Your data stays when you uninstall:** settings, history, and anything still in quarantine (files you may want to restore) are kept in `%LOCALAPPDATA%\OpenJanitor`. Delete that folder yourself if you won't reinstall.

## Privacy

OpenJanitor collects nothing and sends nothing: no telemetry, no accounts, and no update checks. Settings, history, and quarantined files stay on your computer, in `%LOCALAPPDATA%\OpenJanitor`.

- Its window is drawn by Microsoft Edge WebView2, a Microsoft component with its own privacy terms. If WebView2 is missing, the installer downloads it from Microsoft.
- The source code and license buttons in **Settings > About** open a page in your browser, only when you click them.

## Code signing policy

Releases aren't signed yet. Signing is planned for later.

- **Committers and reviewers:** [guipezzi](https://github.com/guipezzi)
- **Approvers of releases:** [guipezzi](https://github.com/guipezzi)

Changes proposed by anyone else are reviewed by a committer before they're merged. Releases are built by GitHub Actions from the tagged source, and each one's SHA-256 checksum is published with it.

## Repository layout

```
crates/
  oj-core/     scan engine, rules, cleanup plans, quarantine, history
  oj-safety/   deny list, path validation, deletion (the only crate allowed to delete files)
  oj-windows/  thin wrappers around Windows APIs (the only crate with unsafe code)
  oj-helper/   the elevated helper, for files that need administrator rights
  oj-cli/      command line tool (for development)
src-tauri/     desktop app shell (Tauri 2): the window and the commands the UI can call
ui/            user interface (React, TypeScript, Tailwind CSS, shadcn/ui)
rules/         cleaning rules (TOML), and their translations in rules/locales/
licenses/      license texts of components that don't ship their own
scripts/       development scripts
e2e/           end-to-end test of the installed app (GitHub Actions only)
docs/          extra documentation, such as asset licenses
```

## Building

You need:

- [Rust](https://rustup.rs) (stable, MSVC toolchain)
- Visual Studio Build Tools with the **Desktop development with C++** workload
- [Node.js](https://nodejs.org) 24 or later (LTS)
- Microsoft Edge WebView2, which comes with Windows 10 and 11

Install the UI dependencies once:

```powershell
npm install
```

## Running the app

```powershell
npm run dev
```

This opens the OpenJanitor window. The first run compiles the Rust code and takes a few minutes. Changes to the UI show up right away; changes to Rust code restart the app.

Development builds run in **test mode**: cleanups report what they would do, and nothing is deleted or moved. Set `OJ_DRY_RUN=0` to change that, on a machine where that's fine.

## Building the installer

```powershell
cargo install cargo-about --version 0.9.3 --locked --features cli
npm run build
```

This builds the app and the helper in release mode, writes `THIRD-PARTY-NOTICES.txt`, and makes the installer in `target\release\bundle\nsis\`. The first time, Tauri downloads the NSIS tools it needs. Pushing a version tag (`v0.1.0`) runs the same build on GitHub, tests the installer end to end, and drafts a release with it.

## Testing

```powershell
cargo test --workspace
npm test
```

The end-to-end test installs the app and cleans for real, so it only runs on a fresh GitHub Actions runner: on pull requests that touch the installer or `e2e/`, before every release, and on demand under **Actions > End-to-end > Run workflow**. Its screenshots are in the run's `e2e-output` artifact. Don't run `e2e/` on your own computer.

## Trying the scanner

The command line tool lists what OpenJanitor would clean. It only reads; it never deletes or moves anything.

```powershell
cargo run -p oj-cli -- scan
cargo run -p oj-cli -- scan --details
cargo run -p oj-cli -- rules
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

OpenJanitor is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version (GPL-3.0-or-later). See [LICENSE](LICENSE) for the full text.
