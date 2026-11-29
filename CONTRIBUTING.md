# Contributing to OpenJanitor

Thanks for helping. OpenJanitor deletes files on people's computers, so safety comes before everything else. Please read [PLANNING.md](PLANNING.md) first, especially §4 (safety model) and §9 (development guardrails).

## Ground rules

1. **Only `crates/oj-safety` may delete or move files.** CI fails if delete or move calls appear anywhere else (`scripts/check-guardrails.ps1`).
2. **Tests never touch the real system.** Use temporary folders and `SystemPaths::fake`, never real Windows or user folders.
3. **Every rule has a test**, and every deny-list entry has a test proving it's blocked.
4. **English everywhere:** code, comments, commits, issues, and docs.
5. **Small pull requests.** Changes to `oj-safety` get extra review.
6. `unsafe` code is only allowed in `crates/oj-windows`, in small, commented blocks.
7. **The UI never touches files directly.** It has no Tauri file system or shell plugin, and its capabilities (`src-tauri/capabilities/`) only allow `core:default`. Anything that reads or changes the disk is a Rust command in `src-tauri`.
8. **Every UI string is a translation key** in `ui/src/locales/en.json`, with its Brazilian Portuguese in `pt-BR.json` (a test checks both have the same keys). Don't write text directly in components. If you can't write the Portuguese, say so in the pull request and someone will.

## Before you open a pull request

Run the same checks CI runs:

```powershell
./scripts/check-guardrails.ps1
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm ci
npm run lint
npm run typecheck
npm test
```

Pull requests that touch the installer or `e2e/` also run the end-to-end test on GitHub (about 20 minutes): it installs the app on a fresh runner and cleans for real. It finds buttons and screens by their English text, so if you rename one it uses, update `e2e/app.mjs` or `e2e/run.mjs` too; every release runs the test as well. Never run `e2e/` on your own computer.

## Dry-run mode

Debug builds default to **dry-run**: destructive operations are reported instead of performed. Set `OJ_DRY_RUN=0` to turn it off on purpose, or `OJ_DRY_RUN=1` to force it on in release builds.

## Adding a cleaning rule

Rules are TOML files in `rules/`. They're data only: a rule can't run commands or scripts. See PLANNING.md §5.3 for the format.

1. Add the rule to a file in `rules/` (or a new file, registered in `crates/oj-core/src/rule.rs`).
2. Use only the allowed variables (`%TEMP%`, `%LOCALAPPDATA%`, `%WINDIR%`, …; see `crates/oj-core/src/vars.rs`).
3. Add a fixture test in `crates/oj-core/tests/fixtures.rs` that builds a fake folder layout and checks the findings.
4. Add its name and description to `rules/locales/pt-BR.toml`, under its id. A test checks that every rule is there.
5. If the rule needs to reach inside a protected folder, the exception goes into `crates/oj-safety/src/deny.rs` and gets reviewed like code. Rule files can never add exceptions.
