# Where apps keep their caches

What the app probe (`.github/workflows/app-probe.yml`, D40) saw, and what each rule does with it. A rule for an app ships only after its folders were seen this way.

**Run:** [46574295242](https://github.com/guipezzi/OpenJanitor/actions/runs/46574295242), 2026-12-01. Each app was installed with winget on its own fresh GitHub runner (Windows Server 2025), opened without signing in for 1 to 4 minutes, and its new folders listed with sizes and file counts.

**Limits:** no account was signed in to, and the apps ran only briefly as an administrator. The folders are real; sizes on a computer in daily use will differ. Folders that only appear after signing in or with real use weren't seen.

## Confirmed

| App (version) | Folder | Programs | Rule |
|---|---|---|---|
| Vivaldi 8.3.4191.47 | `%LOCALAPPDATA%\Vivaldi\User Data`, Chromium's layout (`Default\Cache`, `GrShaderCache`, …) | `vivaldi.exe` | `browser.vivaldi.cache` |
| Notion 7.46.0 | `%APPDATA%\Notion`, and its pages' partition `Partitions\notion` | `Notion.exe` | `app.notion.cache` |
| Figma 126.12.8 | `%APPDATA%\Figma\DesktopProfile\v44` | `Figma.exe` (and `figma_agent.exe`, a background helper) | `app.figma.cache` |
| Postman 12.39.1 | `%APPDATA%\Postman`, and a partition per window and account under `Partitions` | `Postman.exe` | `app.postman.cache` |
| Obsidian 1.15.1 | `%APPDATA%\obsidian` | `Obsidian.exe` | `app.obsidian.cache` |
| Cursor 3.32.24 | `%APPDATA%\Cursor`, VS Code's layout (`CachedData`) | `Cursor.exe` | `app.cursor.cache` |
| Steam 2.10.91.91 | `%LOCALAPPDATA%\Steam\htmlcache`, the profile of its built-in browser | `steam.exe`, `steamwebhelper.exe` | `app.steam.cache` |

Each rule matches only the cache folders the existing browser and app rules match (`Cache`, `Code Cache`, `GPUCache`, the Dawn and shader caches, and VS Code's `CachedData` for Cursor), with files older than 24 hours, and only while the app is closed.

## Seen, and left alone on purpose

- **Notion's `Service Worker`** (352 MB in this run) and **`IndexedDB`**: offline data. Never matched.
- **`Shared Dictionary\cache`** (111 MB in Notion's partition): another Chromium cache, not in the existing rules' list. To look into before matching it.
- **Update packages**: `%LOCALAPPDATA%\obsidian-updater` (324 MB), `Postman\packages` (209 MB), `Figma\packages` (154 MB), `notion-updater` (113 MB). They look like installer files kept by the updaters; whether the apps still need them wasn't checked. A possible later rule.
- **`Local Storage`, `Session Storage`, `Network` (cookies), `WebStorage`**: sign-in and app data. Never matched, and the deny list protects files like `Cookies` anywhere.

## Not confirmed

- **Epic Games Launcher 1.3.210.0:** the `webcache` folders Epic's help names under `%LOCALAPPDATA%\EpicGamesLauncher\Saved` didn't appear in 4 minutes without signing in. Only `Saved\Config` and `Saved\Logs` did. `%LOCALAPPDATA%\Epic Games\EOSOverlay\BrowserCache` belongs to Epic Online Services, which games share. No rule until the web cache is seen.

## Oddities

- The Start menu shortcut the Cursor package made was named **"Grok Build"**, and it pointed to `%LOCALAPPDATA%\Programs\cursor\Cursor.exe`. winget verified the installer's hash. The reason wasn't found: [xAI's Grok Build is a different, command-line tool](https://engadget.com/2249020/how-to-use-spacexai-grok-build), and [Cursor's forum](https://forum.cursor.com/t/how-to-start-up-cursor-cli-or-grok-build-cli/172485.md) mentions only a command name both use. The rule depends on the folder and on `Cursor.exe`, which were confirmed.

## Sources besides the probe

- Notion: [Reset Notion](https://www.notion.com/help/reset-notion) (deletes the whole `%APPDATA%\Notion` folder, sign-in included; the rule doesn't).
- Figma: [help center](https://help.figma.com/hc/en-us/articles/22380853110551) (points to `%APPDATA%\Figma`).
- Epic: [How do I clear the Launcher cache on PC?](https://www.epicgames.com/help/epic-games-store-c-32735058/launcher-support-c-36403860/how-do-i-clear-the-launcher-cache-on-pc-a20673770).
- Steam: [community thread on htmlcache](https://steamcommunity.com/discussions/forum/1/558747288083286747).
- Vivaldi: [BleachBit's cleaner](https://github.com/bleachbit/bleachbit/blob/master/cleaners/vivaldi.xml) (GPL-3.0-or-later), for comparison.
