//! One fixture test per bundled rule (PLANNING.md §5.3): a fake folder
//! layout and the findings the rule should produce.

mod common;

use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use common::{FakeMachine, junction, new_file, old_file, set_age, write_file};
use oj_core::{Evidence, Plan, Policy, RuleSet, RuleStatus, RunningPrograms, ScanResults, Target};
use oj_safety::ProtectedList;

fn bundled() -> RuleSet {
    RuleSet::bundled().unwrap()
}

#[test]
fn user_temp_finds_old_files_only() {
    let m = FakeMachine::new();
    let temp = m.system.local_app_data.join("Temp");
    old_file(&temp.join("old.tmp"));
    old_file(&temp.join(r"setup-1234\old.log"));
    new_file(&temp.join("fresh.tmp"));

    assert_eq!(
        m.found(&bundled(), "windows.temp.user"),
        vec![temp.join("old.tmp"), temp.join(r"setup-1234\old.log")]
    );
    let report = m.scan(&bundled());
    let rule = report
        .rules
        .iter()
        .find(|r| r.rule_id == "windows.temp.user")
        .unwrap();
    assert_eq!(rule.skipped_recent, 1);
    assert!(rule.size_on_disk > 0);
}

#[test]
fn user_temp_never_follows_junctions() {
    let m = FakeMachine::new();
    let temp = m.system.local_app_data.join("Temp");
    let elsewhere = m.root.join("elsewhere");
    old_file(&temp.join("old.tmp"));
    old_file(&elsewhere.join("important.docx"));
    junction(&temp.join("link"), &elsewhere);

    assert_eq!(
        m.found(&bundled(), "windows.temp.user"),
        vec![temp.join("old.tmp")]
    );
}

#[test]
fn user_temp_never_reports_protected_files() {
    let m = FakeMachine::new();
    let temp = m.system.local_app_data.join("Temp");
    old_file(&temp.join("old.tmp"));
    old_file(&temp.join(r".ssh\id_ed25519"));
    old_file(&temp.join(r"profile\Cookies"));

    assert_eq!(
        m.found(&bundled(), "windows.temp.user"),
        vec![temp.join("old.tmp")]
    );
}

#[test]
fn hard_linked_files_count_as_freeing_nothing() {
    let m = FakeMachine::new();
    let temp = m.system.local_app_data.join("Temp");
    old_file(&temp.join("a.bin"));
    fs::hard_link(temp.join("a.bin"), m.root.join("kept-copy.bin")).unwrap();

    let report = m.scan(&bundled());
    let finding = report
        .findings
        .iter()
        .find(|f| f.path == temp.join("a.bin"))
        .unwrap();
    assert_eq!(finding.size_on_disk, 0);
    assert!(finding.evidence.contains(&Evidence::HardLinks { links: 2 }));
    assert!(matches!(
        &finding.evidence[..2],
        [Evidence::FoundBy { rule_id, .. }, Evidence::Age { seconds }]
            if rule_id == "windows.temp.user" && *seconds > 86_400
    ));
}

#[test]
fn system_temp_finds_files_inside_windows_temp_only() {
    let m = FakeMachine::new();
    let windows = &m.system.windows;
    old_file(&windows.join(r"Temp\installer.log"));
    old_file(&windows.join(r"System32\kernel32.dll"));

    assert_eq!(
        m.found(&bundled(), "windows.temp.system"),
        vec![windows.join(r"Temp\installer.log")]
    );
}

#[test]
fn crash_dumps_finds_dmp_files_only() {
    let m = FakeMachine::new();
    let dumps = m.system.local_app_data.join("CrashDumps");
    old_file(&dumps.join("app.exe.1234.dmp"));
    old_file(&dumps.join("notes.txt"));

    assert_eq!(
        m.found(&bundled(), "windows.crash-dumps.user"),
        vec![dumps.join("app.exe.1234.dmp")]
    );
}

#[test]
fn thumbnail_cache_finds_cache_databases_only() {
    let m = FakeMachine::new();
    let explorer = m.system.local_app_data.join(r"Microsoft\Windows\Explorer");
    old_file(&explorer.join("thumbcache_256.db"));
    old_file(&explorer.join("iconcache_32.db"));
    old_file(&explorer.join("ExplorerStartupLog.etl"));
    old_file(&explorer.join(r"sub\thumbcache_96.db"));

    assert_eq!(
        m.found(&bundled(), "windows.thumbnail-cache"),
        vec![
            explorer.join("iconcache_32.db"),
            explorer.join("thumbcache_256.db"),
        ]
    );
}

#[test]
fn missing_locations_are_reported_not_failed() {
    let m = FakeMachine::new();
    let report = m.scan(&bundled());
    for rule in &report.rules {
        if rule.builtin.is_some() {
            // The Recycle Bin is always there, empty on a fresh machine.
            assert_eq!(rule.status, RuleStatus::Scanned, "{}", rule.rule_id);
            assert_eq!(rule.findings, 0);
            continue;
        }
        assert!(
            matches!(
                rule.status,
                RuleStatus::NoLocations | RuleStatus::NotDetected
            ),
            "{}: {:?}",
            rule.rule_id,
            rule.status
        );
        assert_eq!(rule.findings, 0);
    }
}

#[test]
fn every_bundled_rule_has_a_fixture_test() {
    // Keep in sync with the tests below (PLANNING.md §9, rule 5).
    let tested = [
        "windows.temp.user",
        "windows.temp.system",
        "windows.thumbnail-cache",
        "windows.crash-dumps.user",
        "windows.crash-dumps.system",
        "windows.error-reports.user",
        "windows.error-reports.system",
        "windows.logs.old",
        "windows.shader-cache.directx",
        "gpu.nvidia.shader-cache",
        "gpu.amd.shader-cache",
        "gpu.intel.shader-cache",
        "browser.chrome.cache",
        "browser.edge.cache",
        "browser.brave.cache",
        "browser.vivaldi.cache",
        "browser.opera.cache",
        "browser.firefox.cache",
        "app.discord.cache",
        "app.teams.cache",
        "app.slack.cache",
        "app.vscode.cache",
        "app.notion.cache",
        "app.figma.cache",
        "app.postman.cache",
        "app.obsidian.cache",
        "app.cursor.cache",
        "app.steam.cache",
        "windows.recycle-bin",
    ];
    let bundled: Vec<String> = bundled().iter().map(|r| r.rule.id.clone()).collect();
    assert_eq!(bundled, tested);
}

/// Old enough for every rule's minimum age (the longest is 30 days).
const VERY_OLD: Duration = Duration::from_secs(40 * 24 * 60 * 60);

/// Creates every file (old enough for any rule) and checks that `rule_id`
/// finds exactly the ones marked `true`.
fn assert_finds(m: &FakeMachine, rule_id: &str, files: &[(PathBuf, bool)]) {
    for (path, _) in files {
        write_file(path, 8192);
        set_age(path, VERY_OLD);
    }
    let mut expected: Vec<PathBuf> = files
        .iter()
        .filter(|(_, found)| *found)
        .map(|(path, _)| path.clone())
        .collect();
    expected.sort();
    assert_eq!(m.found(&bundled(), rule_id), expected, "{rule_id}");
}

// ----- Crash dumps and error reports -----

#[test]
fn system_crash_dumps_finds_dumps_and_memory_dmp() {
    let m = FakeMachine::new();
    let win = &m.system.windows;
    assert_finds(
        &m,
        "windows.crash-dumps.system",
        &[
            (win.join(r"Minidump\112226-01.dmp"), true),
            (
                win.join(r"LiveKernelReports\WATCHDOG\WD-20261120.dmp"),
                true,
            ),
            (win.join("MEMORY.DMP"), true),
            (win.join(r"Minidump\readme.txt"), false),
            (win.join(r"System32\config.dmp"), false),
        ],
    );
}

#[test]
fn user_error_reports_finds_archived_and_queued_reports() {
    let m = FakeMachine::new();
    let wer = m.system.local_app_data.join(r"Microsoft\Windows\WER");
    assert_finds(
        &m,
        "windows.error-reports.user",
        &[
            (
                wer.join(r"ReportArchive\AppCrash_app.exe_1\Report.wer"),
                true,
            ),
            (wer.join(r"ReportQueue\AppHang_app.exe_2\memory.hdmp"), true),
            (wer.join(r"Temp\in-progress.xml"), false),
        ],
    );
}

#[test]
fn system_error_reports_stay_inside_the_allowed_folders() {
    let m = FakeMachine::new();
    let wer = m.system.program_data.join(r"Microsoft\Windows\WER");
    assert_finds(
        &m,
        "windows.error-reports.system",
        &[
            (wer.join(r"ReportArchive\Kernel_1\Report.wer"), true),
            (wer.join(r"ReportQueue\AppCrash_svc.exe_2\Report.wer"), true),
            (wer.join(r"Temp\in-progress.xml"), false),
        ],
    );
}

#[test]
fn old_windows_logs_need_30_days_and_skip_measured_boot() {
    let m = FakeMachine::new();
    let logs = m.system.windows.join("Logs");
    let old = Duration::from_secs(40 * 24 * 60 * 60);
    let found = [
        logs.join(r"CBS\CbsPersist_20260101.log"),
        logs.join(r"CBS\CbsPersist_20260101.cab"),
        logs.join(r"WindowsUpdate\WindowsUpdate.20260101.etl"),
    ];
    let left_alone = [
        logs.join(r"MeasuredBoot\0000000001-0000000000.log"),
        logs.join(r"DISM\notes.txt"),
    ];
    for path in found.iter().chain(&left_alone) {
        write_file(path, 8192);
        set_age(path, old);
    }
    // Three days old: too recent for this rule.
    old_file(&logs.join(r"CBS\CBS.log"));

    let mut expected = found.to_vec();
    expected.sort();
    assert_eq!(m.found(&bundled(), "windows.logs.old"), expected);
}

// ----- Shader caches -----

#[test]
fn shader_caches_skip_files_used_in_the_last_30_days() {
    let m = FakeMachine::new();
    let cache = m.system.local_app_data.join(r"NVIDIA\DXCache");
    // Three days old: a game played recently.
    old_file(&cache.join("recent.nvph"));
    write_file(&cache.join("stale.nvph"), 8192);
    set_age(&cache.join("stale.nvph"), VERY_OLD);

    assert_eq!(
        m.found(&bundled(), "gpu.nvidia.shader-cache"),
        vec![cache.join("stale.nvph")]
    );
}

#[test]
fn driver_shader_caches_and_the_recycle_bin_are_low_risk_but_not_recommended() {
    for compiled in bundled().iter() {
        let rule = &compiled.rule;
        let opts_out = rule.id.starts_with("gpu.") || rule.id == "windows.recycle-bin";
        if opts_out {
            assert_eq!(rule.risk, oj_core::Risk::Low, "{}", rule.id);
        }
        assert_eq!(rule.recommended, !opts_out, "{}", rule.id);
    }
}

#[test]
fn directx_shader_cache_finds_everything_inside() {
    let m = FakeMachine::new();
    let cache = m.system.local_app_data.join("D3DSCache");
    assert_finds(
        &m,
        "windows.shader-cache.directx",
        &[(cache.join(r"14e06600741f2647\shader.idx"), true)],
    );
}

#[test]
fn nvidia_shader_cache_finds_both_locations_only() {
    let m = FakeMachine::new();
    let local = m.system.local_app_data.join("NVIDIA");
    let local_low = m.system.user_profile.join(r"AppData\LocalLow\NVIDIA");
    assert_finds(
        &m,
        "gpu.nvidia.shader-cache",
        &[
            (local.join(r"DXCache\abc.toc"), true),
            (local.join(r"GLCache\1\2.bin"), true),
            (local_low.join(r"DXCache\def.toc"), true),
            (local_low.join(r"PerDriverVersion\DXCache\ghi.toc"), true),
            (
                local.join(r"NvBackend\ApplicationOntology\data.json"),
                false,
            ),
        ],
    );
}

#[test]
fn amd_shader_cache_leaves_settings_alone() {
    let m = FakeMachine::new();
    let amd = m.system.local_app_data.join("AMD");
    assert_finds(
        &m,
        "gpu.amd.shader-cache",
        &[
            (amd.join(r"DxCache\a.parc"), true),
            (amd.join(r"VkCache\b.parc"), true),
            (amd.join(r"CN\settings.json"), false),
        ],
    );
}

#[test]
fn intel_shader_cache_finds_everything_inside() {
    let m = FakeMachine::new();
    let cache = m
        .system
        .user_profile
        .join(r"AppData\LocalLow\Intel\ShaderCache");
    assert_finds(
        &m,
        "gpu.intel.shader-cache",
        &[(cache.join(r"CompiledShaders\x.bin"), true)],
    );
}

// ----- Browsers -----

/// Chrome, Edge, and Brave share Chromium's layout.
fn assert_chromium_cache_only(rule_id: &str, user_data: &str) {
    let m = FakeMachine::new();
    let data = m.system.local_app_data.join(user_data);
    assert_finds(
        &m,
        rule_id,
        &[
            (data.join(r"Default\Cache\Cache_Data\f_000001"), true),
            (data.join(r"Profile 1\Code Cache\js\index"), true),
            (data.join(r"Default\GPUCache\data_0"), true),
            (data.join(r"GrShaderCache\data_1"), true),
            (data.join(r"Default\History"), false),
            (data.join(r"Default\Network\Cookies"), false),
            (
                data.join(r"Default\Local Storage\leveldb\000003.log"),
                false,
            ),
            (
                data.join(r"Default\Service Worker\CacheStorage\abc\index"),
                false,
            ),
            (data.join(r"Default\Extensions\abc\1.0\Cache\x.js"), false),
            // Personal-data names stay protected even inside a cache folder.
            (data.join(r"Default\Cache\Login Data"), false),
            (data.join("Local State"), false),
        ],
    );
}

#[test]
fn chrome_cache_finds_cache_folders_only() {
    assert_chromium_cache_only("browser.chrome.cache", r"Google\Chrome\User Data");
}

#[test]
fn edge_cache_finds_cache_folders_only() {
    assert_chromium_cache_only("browser.edge.cache", r"Microsoft\Edge\User Data");
}

#[test]
fn brave_cache_finds_cache_folders_only() {
    assert_chromium_cache_only(
        "browser.brave.cache",
        r"BraveSoftware\Brave-Browser\User Data",
    );
}

#[test]
fn vivaldi_cache_finds_cache_folders_only() {
    assert_chromium_cache_only("browser.vivaldi.cache", r"Vivaldi\User Data");
}

#[test]
fn opera_cache_covers_local_roaming_and_gx() {
    let m = FakeMachine::new();
    let local = m.system.local_app_data.join(r"Opera Software\Opera Stable");
    let roaming = m
        .system
        .roaming_app_data
        .join(r"Opera Software\Opera Stable");
    let gx = m
        .system
        .local_app_data
        .join(r"Opera Software\Opera GX Stable");
    assert_finds(
        &m,
        "browser.opera.cache",
        &[
            (local.join(r"Cache\Cache_Data\f_1"), true),
            (roaming.join(r"Code Cache\js\index"), true),
            (roaming.join(r"GPUCache\data_0"), true),
            (roaming.join(r"Default\Cache\Cache_Data\f_2"), true),
            (gx.join(r"Cache\Cache_Data\f_3"), true),
            (roaming.join("Cookies"), false),
            (
                roaming.join(r"Service Worker\CacheStorage\abc\index"),
                false,
            ),
            (roaming.join(r"Local Storage\leveldb\000003.log"), false),
        ],
    );
}

#[test]
fn firefox_cache_reads_the_local_profile_half_only() {
    let m = FakeMachine::new();
    let profile = m
        .system
        .local_app_data
        .join(r"Mozilla\Firefox\Profiles\abc123.default-release");
    let roaming_profile = m
        .system
        .roaming_app_data
        .join(r"Mozilla\Firefox\Profiles\abc123.default-release");
    assert_finds(
        &m,
        "browser.firefox.cache",
        &[
            (profile.join(r"cache2\entries\0A1B2C"), true),
            (profile.join(r"startupCache\scriptCache.bin"), true),
            (profile.join(r"thumbnails\page.png"), true),
            (profile.join(r"jumpListCache\icon.ico"), true),
            (profile.join(r"shader-cache\blob"), true),
            (profile.join(r"safebrowsing\google.vlpset"), false),
            (roaming_profile.join(r"cache2\entries\never-here"), false),
            (roaming_profile.join("places.sqlite"), false),
        ],
    );
}

// ----- Apps -----

#[test]
fn discord_cache_leaves_messages_and_the_app_alone() {
    let m = FakeMachine::new();
    let discord = m.system.roaming_app_data.join("discord");
    let ptb = m.system.roaming_app_data.join("discordptb");
    assert_finds(
        &m,
        "app.discord.cache",
        &[
            (discord.join(r"Cache\Cache_Data\f_1"), true),
            (discord.join(r"Code Cache\js\index"), true),
            (discord.join(r"GPUCache\data_0"), true),
            (discord.join(r"ShaderCache\data_1"), true),
            (ptb.join(r"Cache\Cache_Data\f_2"), true),
            (discord.join(r"Local Storage\leveldb\000003.log"), false),
            (
                discord.join(r"1.0.9269\modules\discord_voice\x.node"),
                false,
            ),
            (discord.join("settings.json"), false),
        ],
    );
}

#[test]
fn teams_cache_stays_inside_the_webview_caches() {
    let m = FakeMachine::new();
    let teams = m
        .system
        .local_app_data
        .join(r"Packages\MSTeams_8wekyb3d8bbwe\LocalCache\Microsoft\MSTeams");
    let webview = teams.join("EBWebView");
    assert_finds(
        &m,
        "app.teams.cache",
        &[
            (webview.join(r"WV2Profile_tfw\Cache\Cache_Data\f_1"), true),
            (webview.join(r"WV2Profile_tfw\Code Cache\js\index"), true),
            (webview.join(r"GrShaderCache\data_0"), true),
            (
                webview.join(r"WV2Profile_tfw\IndexedDB\teams.db\000003.log"),
                false,
            ),
            (teams.join(r"Logs\MSTeams_2026-11-20.log"), false),
            (teams.join("app_settings.json"), false),
        ],
    );
}

#[test]
fn slack_cache_covers_both_installs() {
    let m = FakeMachine::new();
    let slack = m.system.roaming_app_data.join("Slack");
    let store = m
        .system
        .local_app_data
        .join(r"Packages\91750D7E.Slack_8she8kybcnzg4\LocalCache\Roaming\Slack");
    assert_finds(
        &m,
        "app.slack.cache",
        &[
            (slack.join(r"Cache\Cache_Data\f_1"), true),
            (slack.join(r"GPUCache\data_0"), true),
            (store.join(r"Code Cache\js\index"), true),
            (slack.join(r"storage\root-state.json"), false),
            (slack.join(r"Local Storage\leveldb\000003.log"), false),
        ],
    );
}

#[test]
fn vscode_cache_leaves_settings_and_unsaved_work_alone() {
    let m = FakeMachine::new();
    let code = m.system.roaming_app_data.join("Code");
    assert_finds(
        &m,
        "app.vscode.cache",
        &[
            (code.join(r"Cache\Cache_Data\f_1"), true),
            (code.join(r"CachedData\0123abcd\chrome\js\x.code"), true),
            (
                code.join(r"CachedExtensionVSIXs\ms-python.python-2026.1.0"),
                true,
            ),
            (code.join(r"User\settings.json"), false),
            (code.join(r"User\workspaceStorage\abc\state.vscdb"), false),
            (code.join(r"Backups\1234\file\untitled-1"), false),
            (code.join(r"logs\20261120T101010\main.log"), false),
        ],
    );
}

// The layouts below are the ones the app probe saw (D40, docs/app-caches.md).

#[test]
fn notion_cache_leaves_offline_pages_and_the_sign_in_alone() {
    let m = FakeMachine::new();
    let notion = m.system.roaming_app_data.join("Notion");
    let partition = notion.join(r"Partitions\notion");
    assert_finds(
        &m,
        "app.notion.cache",
        &[
            (notion.join(r"Code Cache\js\index"), true),
            (notion.join(r"GPUCache\data_0"), true),
            (partition.join(r"Cache\Cache_Data\f_1"), true),
            (partition.join(r"Code Cache\js\index"), true),
            (partition.join(r"DawnWebGPUCache\data_1"), true),
            (
                partition.join(r"Service Worker\CacheStorage\abc\index"),
                false,
            ),
            (
                partition.join(r"IndexedDB\https_www.notion.so_0.indexeddb.leveldb\000003.log"),
                false,
            ),
            (partition.join(r"Local Storage\leveldb\000003.log"), false),
            (partition.join(r"Shared Dictionary\cache\f_1"), false),
            (partition.join(r"Network\Cookies"), false),
            (notion.join(r"logs\main.log"), false),
        ],
    );
}

#[test]
fn figma_cache_covers_each_desktop_profile() {
    let m = FakeMachine::new();
    let figma = m.system.roaming_app_data.join("Figma");
    let profile = figma.join(r"DesktopProfile\v44");
    assert_finds(
        &m,
        "app.figma.cache",
        &[
            (profile.join(r"Cache\Cache_Data\f_1"), true),
            (profile.join(r"GPUCache\data_0"), true),
            (figma.join(r"DesktopProfile\v45\Code Cache\js\index"), true),
            (figma.join(r"ShaderCache\data_1"), true),
            (
                profile.join(r"IndexedDB\https_www.figma.com_0\000003.log"),
                false,
            ),
            (profile.join(r"Local Storage\leveldb\000003.log"), false),
            (figma.join(r"Desktop\settings.json"), false),
        ],
    );
}

#[test]
fn postman_cache_covers_every_partition() {
    let m = FakeMachine::new();
    let postman = m.system.roaming_app_data.join("Postman");
    let partitions = postman.join("Partitions");
    assert_finds(
        &m,
        "app.postman.cache",
        &[
            (postman.join(r"Code Cache\js\index"), true),
            (
                partitions.join(r"406ff7c8-2042-41ab-bc58-cf1246ee6a36\Cache\Cache_Data\f_1"),
                true,
            ),
            (partitions.join(r"postman_shell\GPUCache\data_0"), true),
            (
                partitions.join(r"406ff7c8-2042-41ab-bc58-cf1246ee6a36\IndexedDB\x\000003.log"),
                false,
            ),
            (
                partitions.join(r"browser-tab\Local Storage\leveldb\000003.log"),
                false,
            ),
            (postman.join(r"storage\app.json"), false),
            (postman.join(r"Postman_Config\config.json"), false),
        ],
    );
}

#[test]
fn obsidian_cache_leaves_settings_alone() {
    let m = FakeMachine::new();
    let obsidian = m.system.roaming_app_data.join("obsidian");
    assert_finds(
        &m,
        "app.obsidian.cache",
        &[
            (obsidian.join(r"Cache\Cache_Data\f_1"), true),
            (obsidian.join(r"Code Cache\js\index"), true),
            (obsidian.join(r"GPUCache\data_0"), true),
            (obsidian.join("obsidian.json"), false),
            (obsidian.join(r"Local Storage\leveldb\000003.log"), false),
        ],
    );
}

#[test]
fn cursor_cache_leaves_settings_and_chats_alone() {
    let m = FakeMachine::new();
    let cursor = m.system.roaming_app_data.join("Cursor");
    assert_finds(
        &m,
        "app.cursor.cache",
        &[
            (cursor.join(r"Cache\Cache_Data\f_1"), true),
            (cursor.join(r"CachedData\0123abcd\chrome\js\x.code"), true),
            (cursor.join(r"User\settings.json"), false),
            (cursor.join(r"User\globalStorage\state.vscdb"), false),
            (cursor.join(r"User\workspaceStorage\abc\state.vscdb"), false),
            (
                cursor.join(r"CachedProfilesData\__default__profile__\extensions.json"),
                false,
            ),
            (cursor.join(r"logs\20261201T101010\main.log"), false),
        ],
    );
}

#[test]
fn steam_cache_stays_inside_its_web_profile() {
    let m = FakeMachine::new();
    let steam = m.system.local_app_data.join("Steam");
    let web = steam.join(r"htmlcache\Default");
    assert_finds(
        &m,
        "app.steam.cache",
        &[
            (web.join(r"Cache\Cache_Data\f_1"), true),
            (web.join(r"Code Cache\js\index"), true),
            (steam.join(r"htmlcache\GrShaderCache\data_0"), true),
            (web.join(r"Local Storage\leveldb\000003.log"), false),
            (web.join(r"Network\Cookies"), false),
            (web.join(r"Sync Data\LevelDB\000003.log"), false),
            (steam.join("local.vdf"), false),
        ],
    );
}

// ----- Recycle Bin -----

#[test]
fn recycle_bin_is_one_finding_for_the_system_drive() {
    let m = FakeMachine::new();
    m.bin.set('C', 42, 1_500_000);
    m.bin.set('D', 7, 70_000);

    let report = m.scan(&bundled());
    let rule = report
        .rules
        .iter()
        .find(|r| r.rule_id == "windows.recycle-bin")
        .unwrap();
    assert_eq!(rule.status, RuleStatus::Scanned);
    assert_eq!(rule.builtin.as_deref(), Some("recycle-bin"));
    assert_eq!(rule.roots, [PathBuf::from(r"C:\$Recycle.Bin")]);
    assert_eq!((rule.findings, rule.size_on_disk), (1, 1_500_000));

    let bins: Vec<_> = report
        .findings
        .iter()
        .filter(|f| f.rule_id == "windows.recycle-bin")
        .collect();
    assert_eq!(
        bins.len(),
        1,
        "only the system drive, until drive selection"
    );
    let bin = bins[0];
    assert_eq!(bin.path, PathBuf::from(r"C:\$Recycle.Bin"));
    assert_eq!((bin.file_count, bin.size_on_disk), (42, 1_500_000));
    assert!(matches!(
        bin.target,
        Target::RecycleBin { drive: 'C', contents } if contents.items == 42
    ));
}

#[test]
fn recycle_bin_ignores_the_minimum_age_but_is_never_preselected() {
    let m = FakeMachine::new();
    m.bin.set('C', 1, 100);
    let mut options = oj_core::ScanOptions::new(oj_core::Level::Simple);
    options.min_age_floor = Some(Duration::from_secs(30 * 24 * 60 * 60));
    let results = ScanResults::new(m.scan_options(&bundled(), &options));

    let category = results
        .categories()
        .into_iter()
        .find(|c| c.name == "recycle-bin")
        .expect("emptied as a whole, however recent");
    assert_eq!(category.builtin.as_deref(), Some("recycle-bin"));
    let rule = &category.children.as_ref().unwrap()[0];
    assert_eq!(rule.recommended, Some(false));
    let drive = &results.children(rule.id, 0, 10).unwrap().items[0];
    assert_eq!(drive.kind, oj_core::NodeKind::RecycleBin);
    assert_eq!((drive.name.as_str(), drive.file_count), ("C:", 1));
    assert!(!drive.has_children);

    let plan = Plan::build(
        &results,
        &std::collections::HashMap::from([(drive.id, true)]),
        &Policy::default(),
        &RunningPrograms::default(),
    );
    assert_eq!(plan.summary().recycle_bins.len(), 1);
    assert_eq!(plan.summary().files(), 0, "it isn't counted as files");
}

#[test]
fn recycle_bin_finds_nothing_when_empty_or_protected() {
    let m = FakeMachine::new();
    let found = |m: &FakeMachine, protected: &ProtectedList| {
        m.scan_protected(&bundled(), protected)
            .rules
            .into_iter()
            .find(|r| r.rule_id == "windows.recycle-bin")
            .unwrap()
    };
    let empty = found(&m, &ProtectedList::new());
    assert_eq!((empty.status, empty.findings), (RuleStatus::Scanned, 0));

    m.bin.set('C', 3, 300);
    let protected = ProtectedList::from_entries(vec![oj_safety::Entry {
        kind: oj_safety::EntryKind::Rule,
        value: "windows.recycle-bin".into(),
        label: None,
        added_at: 0,
    }])
    .unwrap();
    let report = found(&m, &protected);
    assert_eq!((report.status, report.findings), (RuleStatus::Protected, 0));
}

// ----- Drive selection (D33) -----

/// The drive the fake machine is on, and one it isn't.
fn here_and_elsewhere(m: &FakeMachine) -> (char, char) {
    let here = m
        .root
        .to_str()
        .unwrap()
        .chars()
        .next()
        .unwrap()
        .to_ascii_uppercase();
    (here, if here == 'Q' { 'R' } else { 'Q' })
}

#[test]
fn locations_on_drives_that_arent_selected_are_left_alone() {
    let m = FakeMachine::new();
    let (here, elsewhere) = here_and_elsewhere(&m);
    old_file(&m.system.local_app_data.join(r"Temp\old.tmp"));
    m.bin.set(here, 2, 200);
    m.bin.set(elsewhere, 5, 500);

    let mut options = oj_core::ScanOptions::new(oj_core::Level::Simple);
    options.drives = Some(vec![elsewhere]);
    let report = m.scan_options(&bundled(), &options);

    let temp = report
        .rules
        .iter()
        .find(|r| r.rule_id == "windows.temp.user")
        .unwrap();
    assert_eq!(temp.status, RuleStatus::NotSelected);
    assert!(
        temp.warnings[0].contains("isn't selected"),
        "{:?}",
        temp.warnings
    );
    let bins: Vec<(char, u64)> = report
        .findings
        .iter()
        .filter_map(|f| match f.target {
            Target::RecycleBin { drive, contents } => Some((drive, contents.items)),
            Target::File(_) => None,
        })
        .collect();
    assert_eq!(
        bins,
        [(elsewhere, 5)],
        "only the selected drive's Recycle Bin"
    );
    assert_eq!(report.drives, Some(vec![elsewhere]));
}

#[test]
fn every_selected_drive_gets_its_recycle_bin_read() {
    let m = FakeMachine::new();
    let (here, elsewhere) = here_and_elsewhere(&m);
    old_file(&m.system.local_app_data.join(r"Temp\old.tmp"));
    m.bin.set(here, 2, 200);
    m.bin.set(elsewhere, 5, 500);

    let mut options = oj_core::ScanOptions::new(oj_core::Level::Simple);
    options.drives = Some(vec![here, elsewhere]);
    let results = ScanResults::new(m.scan_options(&bundled(), &options));

    let report = results.report();
    let temp = report
        .rules
        .iter()
        .find(|r| r.rule_id == "windows.temp.user")
        .unwrap();
    assert_eq!((temp.status, temp.findings), (RuleStatus::Scanned, 1));
    let category = results
        .categories()
        .into_iter()
        .find(|c| c.name == "recycle-bin")
        .unwrap();
    assert_eq!((category.file_count, category.size_on_disk), (7, 700));
    let rule = &category.children.as_ref().unwrap()[0];
    let mut drives: Vec<String> = results
        .children(rule.id, 0, 10)
        .unwrap()
        .items
        .into_iter()
        .map(|n| n.name)
        .collect();
    drives.sort();
    let mut expected = vec![format!("{here}:"), format!("{elsewhere}:")];
    expected.sort();
    assert_eq!(drives, expected);
}
