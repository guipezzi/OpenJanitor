// Writes THIRD-PARTY-NOTICES.txt at the repository root: the licenses of the
// software the installed app includes (D36). The installer ships it next to
// the app, and Settings > About opens it.
//
// - Rust crates: cargo-about (configured by about.toml, laid out by
//   about.hbs), for the crates the app and the helper link on Windows.
// - JavaScript packages: the UI's production dependencies, with the license
//   text each package ships.
// - Other components: what a package brings along under a license of its own
//   that it doesn't ship (licenses/).
//
// Needs `cargo install cargo-about --version 0.9.3 --locked --features cli` once.
import { execFileSync, execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const RULE = '-'.repeat(80)

function rust() {
  // cargo-about refuses to print when run from PowerShell (to dodge its
  // encoding), so it writes to a file in the build output instead.
  const listing = path.join(root, 'target', 'third-party-rust.txt')
  fs.mkdirSync(path.dirname(listing), { recursive: true })
  execFileSync('cargo', ['about', 'generate', '--fail', '-o', listing, 'about.hbs'], {
    cwd: root,
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  return fs.readFileSync(listing, 'utf8')
}

const LICENSE_FILES = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i

/** The UI's production dependencies, each once: name, version, folder. */
function npmPackages() {
  // npm is a .cmd script on Windows, so it runs through the shell; the
  // command is fixed text.
  const listing = execSync('npm ls --omit=dev --all --long --json --workspace ui', {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  })
  const found = new Map()
  const visit = (dependencies = {}) => {
    for (const [name, info] of Object.entries(dependencies)) {
      if (!info.version || !info.path) continue
      const key = `${name}@${info.version}`
      if (!found.has(key)) {
        found.set(key, { name, version: info.version, folder: info.path })
        visit(info.dependencies)
      }
    }
  }
  const tree = JSON.parse(listing)
  for (const workspace of Object.values(tree.dependencies ?? {})) visit(workspace.dependencies)
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

function npm() {
  const sections = []
  for (const { name, version, folder } of npmPackages()) {
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'))
    const license = typeof manifest.license === 'string' ? manifest.license : 'see the package'
    const texts = fs
      .readdirSync(folder)
      .filter((file) => LICENSE_FILES.test(file))
      .sort()
      .map((file) => fs.readFileSync(path.join(folder, file), 'utf8').trim())
    sections.push(
      [
        RULE,
        `${name} ${version} (${license})`,
        '',
        texts.length > 0 ? texts.join('\n\n') : `Licensed under ${license}. The package ships no license text.`,
      ].join('\n'),
    )
  }
  return sections.join('\n\n')
}

function others() {
  // The webview2-com-sys crate links Microsoft's static WebView2 loader into
  // the app, and has only its own (MIT) license.
  const loader = fs.readFileSync(path.join(root, 'licenses', 'webview2-loader.txt'), 'utf8').trim()
  return [RULE, 'Microsoft Edge WebView2 SDK: the static loader (BSD-3-Clause)', '', loader].join('\n')
}

const notices = [
  'OpenJanitor third-party notices',
  '',
  'OpenJanitor is free software, licensed under the GNU General Public License,',
  'version 3 or later. It includes the software listed below, under the terms',
  'that follow each entry.',
  '',
  '',
  'RUST CRATES',
  '',
  rust().trim(),
  '',
  '',
  'JAVASCRIPT PACKAGES (the user interface)',
  '',
  npm(),
  '',
  '',
  'OTHER COMPONENTS',
  '',
  others(),
  '',
].join('\n')

const out = path.join(root, 'THIRD-PARTY-NOTICES.txt')
fs.writeFileSync(out, notices.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'))
console.log(`Wrote ${path.relative(root, out)} (${Math.round(notices.length / 1024)} KB)`)
