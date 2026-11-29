//! OpenJanitor's scan engine and cleaning rules (PLANNING.md §5).
//!
//! Scanning is read-only: this crate finds candidates and explains them.
//! Cleaning runs a plan the user confirmed, and every file operation in it
//! goes through `oj-safety`.

#![forbid(unsafe_code)]

pub mod age;
pub mod clean;
pub mod drives;
pub mod elevated;
pub mod history;
pub mod history_view;
pub mod quarantine;
pub mod results;
pub mod rule;
pub mod running;
pub mod scan;
pub mod settings;
pub mod translations;
pub mod vars;

pub use clean::{
    Action, BinSkip, BinTally, CleanProgress, CleanReport, Cleaner, OpenApp, Plan, PlanSummary,
    Policy, QuarantineGroup, QuarantinedGroup, SkipCount, Tally,
};
pub use drives::{Connection, Drive, DriveStatus, Media};
pub use elevated::{
    AppMessage, Checker, ElevatedError, ElevatedItem, ElevatedRequest, Elevator, HelperMessage,
    HelperRequest, PROTOCOL_VERSION, ScanRequest, ScannedFile,
};
pub use history::{History, QuarantineAction};
pub use history_view::{
    DETAIL_DAYS, EntryKind, HistoryEntry, HistoryFile, HistoryFilePage, HistoryTotals, HistoryView,
    trim_history,
};
pub use oj_safety::CancelToken;
pub use quarantine::{
    Conflicts, ItemRef, NextExpiry, QuarantineKeeper, QuarantineReport, QuarantineSummary,
    QuarantineView, UnreadableBatch, restore_conflicts,
};
pub use results::{ChildPage, DriveTally, NodeId, NodeKind, NodeView, ScanResults};
pub use rule::{App, CompiledRule, Level, RECYCLE_BIN, Risk, Rule, RuleError, RuleSet};
pub use running::RunningPrograms;
pub use scan::{
    Evidence, Finding, RuleReport, RuleStatus, ScanOptions, ScanProgress, ScanReport, Scanner,
    Target,
};
pub use settings::{Language, Settings, SettingsChoices, SettingsError, Theme};
pub use translations::{RuleText, RuleTexts, TranslationError, bundled_rule_texts};
pub use vars::{EnvVars, Vars};
