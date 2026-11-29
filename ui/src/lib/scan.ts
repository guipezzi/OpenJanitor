// The UI's only way into the scanner: read-only commands in src-tauri.
// These types mirror the JSON the Rust side sends.
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'

export type Level = 'simple' | 'advanced'
export type Risk = 'low' | 'medium' | 'review'
/** `not_selected`: its locations are on drives that aren't selected. */
export type RuleStatus = 'scanned' | 'not_detected' | 'no_locations' | 'not_selected' | 'protected'

export interface WalkStats {
  files: number
  directories: number
  skipped_reparse_points: number
  skipped_cloud_files: number
  skipped_protected: number
  unreadable: number
  unreadable_samples: string[]
}

/** The program a rule cleans up after, such as a browser (oj_core::App). */
export interface App {
  name: string
  /** Program file names, such as "chrome.exe". */
  processes: string[]
}

/** What one rule found (oj_core::RuleReport). */
export interface RuleReport {
  rule_id: string
  name: string
  description: string
  category: string
  level: Level
  risk: Risk
  /** Whether "Select recommended" may pick it (only if it's also low risk). */
  recommended: boolean
  needs_admin: boolean
  /** The built-in action it runs instead of matching files, such as `recycle-bin`. */
  builtin?: string
  /** While this app runs, the rule's files are left out of cleanups. */
  app?: App
  status: RuleStatus
  roots: string[]
  findings: number
  size_on_disk: number
  skipped_recent: number
  skipped_duplicates: number
  /** Matching files the user protected. */
  skipped_user_protected: number
  walk: WalkStats
  warnings: string[]
}

/** Where a running scan is (oj_core::ScanProgress). */
export interface ScanProgress {
  /** Position of the rule being scanned, counting from 0. */
  rule_index: number
  rule_count: number
  rule_id: string
  rule_name: string
  files_checked: number
  findings: number
  size_on_disk: number
}

/**
 * `recycle_bin` is one drive's Recycle Bin, cleaned as a whole; its name is
 * the drive (`C:`). `batch` is one cleanup's files in quarantine (the
 * quarantine tree only).
 */
export type NodeKind =
  | 'category'
  | 'rule'
  | 'location'
  | 'folder'
  | 'file'
  | 'recycle_bin'
  | 'batch'

/** One reason a file was found (oj_core::Evidence). The UI writes the sentence. */
export type Evidence =
  /** A rule found it in one of its locations. */
  | { kind: 'found_by'; location: string; rule_id: string }
  /** How long before the scan it last changed. */
  | { kind: 'age'; seconds: number }
  /** It has other hard links, so deleting it frees no space. */
  | { kind: 'hard_links'; links: number }
  /** How many items Windows counts in a drive's Recycle Bin (drive: "C"). */
  | { kind: 'recycle_bin_items'; drive: string; items: number }
  /** A Recycle Bin's size is the one Windows reports. */
  | { kind: 'recycle_bin_size' }

/** One item of the results tree (oj_core::NodeView). */
export interface NodeView {
  id: number
  kind: NodeKind
  name: string
  rule_id?: string
  risk?: Risk
  recommended?: boolean
  /** The rule's built-in action; a category has one when all its rules share it. */
  builtin?: string
  needs_admin: boolean
  size_on_disk: number
  /** For the Recycle Bin, the items in it. */
  file_count: number
  /** Seconds since the Unix epoch. 0 for the Recycle Bin. */
  last_modified: number
  /** For display only: commands take node ids, never paths. */
  path?: string
  evidence?: Evidence[]
  /** Quarantine tree only: when the files went in (seconds since the Unix epoch). */
  quarantined_at?: number
  /** Quarantine tree only: when the first of the files may be deleted for good. */
  expires_at?: number
  has_children: boolean
  /** Children sent ahead of time; otherwise use scanChildren. */
  children?: NodeView[]
}

export interface ChildPage {
  items: NodeView[]
  total: number
}

export interface ScanOverview {
  scan_id: number
  level: Level
  findings_total: number
  size_on_disk_total: number
  rules: RuleReport[]
  /** Categories, biggest first, each with its rules in `children`. */
  categories: NodeView[]
  /** What the results could free on each drive, for the drive bars. */
  cleanable_by_drive: DriveTally[]
}

/** What the results could free on one drive (oj_core::DriveTally). */
export interface DriveTally {
  /** Such as "C". */
  drive: string
  files: number
  size: number
}

export type ScanOutcome =
  | { status: 'completed'; overview: ScanOverview }
  | { status: 'cancelled' }

/**
 * The rule needs administrator rights and some of its folders couldn't be
 * read, so it may have missed files. (The elevated helper will read them.)
 */
export function couldNotRead(rule: RuleReport): boolean {
  return rule.needs_admin && rule.walk.unreadable > 0
}

/** The Recycle Bin, or something made only of it: counted in items, not files. */
export function isRecycleBin(node: NodeView): boolean {
  return node.builtin === 'recycle-bin'
}

/** False when the UI runs in a plain browser instead of the Tauri window. */
export function canScan(): boolean {
  return isTauri()
}

/** Runs a read-only scan. Nothing is deleted or moved. */
export function scan(
  level: Level,
  onProgress: (progress: ScanProgress) => void,
): Promise<ScanOutcome> {
  const channel = new Channel<ScanProgress>()
  channel.onmessage = onProgress
  return invoke<ScanOutcome>('scan', { level, onProgress: channel })
}

/** Stops the running scan; `scan` then resolves as cancelled. */
export function cancelScan(): Promise<void> {
  return invoke('cancel_scan')
}

/** One page of a results tree node's children. */
export function scanChildren(
  scanId: number,
  nodeId: number,
  offset: number,
  limit: number,
): Promise<ChildPage> {
  return invoke<ChildPage>('scan_children', { scanId, nodeId, offset, limit })
}

/** How "Check with admin rights" ended (D35). */
export type AdminScanOutcome =
  /** New results under a new scan id; the selection starts over. */
  | { status: 'completed'; overview: ScanOverview }
  /** The user said no to Windows' prompt; the results are unchanged. */
  | { status: 'declined' }
  | { status: 'cancelled' }

/**
 * Scans the rules that need administrator rights again, through the elevated
 * helper (one UAC prompt). Only reads. Stopped with cancelScan.
 */
export function scanWithAdmin(
  scanId: number,
  onProgress: (progress: ScanProgress) => void,
): Promise<AdminScanOutcome> {
  const channel = new Channel<ScanProgress>()
  channel.onmessage = onProgress
  return invoke<AdminScanOutcome>('scan_with_admin', { scanId, onProgress: channel })
}

/** Shows a location, folder, or file from the results in File Explorer. */
export function revealInExplorer(scanId: number, nodeId: number): Promise<void> {
  return invoke('reveal_in_explorer', { scanId, nodeId })
}

/** Opens the Recycle Bin in File Explorer, to check or restore something first. */
export function openRecycleBin(): Promise<void> {
  return invoke('open_recycle_bin')
}
