// Puts the release build of the elevated helper where the installer build
// looks for it (PLANNING.md section 4.6 and D36):
// src-tauri/binaries/openjanitor-helper-<target triple>.exe. The installer
// then places it next to the app in Program Files.
//
// Run after `cargo build --release -p oj-helper`; `npm run release:build`
// does both.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

const host = execFileSync('rustc', ['-vV'], { encoding: 'utf8' })
  .split(/\r?\n/)
  .find((line) => line.startsWith('host:'))
  ?.slice('host:'.length)
  .trim()
if (!host) {
  console.error("Couldn't tell the Rust target from `rustc -vV`.")
  process.exit(1)
}

const from = path.join(root, 'target', 'release', 'openjanitor-helper.exe')
if (!fs.existsSync(from)) {
  console.error(`${from} is missing. Run "cargo build --release -p oj-helper" first.`)
  process.exit(1)
}
const folder = path.join(root, 'src-tauri', 'binaries')
fs.mkdirSync(folder, { recursive: true })
const to = path.join(folder, `openjanitor-helper-${host}.exe`)
fs.copyFileSync(from, to)
console.log(`Staged ${path.relative(root, to)}`)
