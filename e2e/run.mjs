// OpenJanitor's end-to-end test (D38): drives the installed app the way a
// person would, through a real cleanup, the quarantine, and a language
// switch, and checks the disk after each step (e2e/machine.ps1).
//
// Run it on a disposable Windows machine, after `machine.ps1 prepare` and
// `machine.ps1 install`; it makes the files it cleans itself. It deletes
// files for real: don't run it on your own computer.
//
// Screenshots, state, and any failure's details go to e2e-output/ (or
// $E2E_OUTPUT). Needs Node 22 or later and PowerShell 7 (pwsh).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { App } from './app.mjs'
import { connect } from './cdp.mjs'

const here = import.meta.dirname
const outDir = process.env.E2E_OUTPUT ?? path.join(here, '..', 'e2e-output')
fs.mkdirSync(outDir, { recursive: true })

const PORT = 9222
const RESULTS = 'Scan results'
const QUARANTINE = 'Files in quarantine'

function machine(command) {
  return execFileSync('pwsh', ['-NoProfile', '-File', path.join(here, 'machine.ps1'), command], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trimEnd()
}

/** Runs a machine.ps1 check, showing its lines. */
function check(command) {
  console.log(machine(command))
}

/** Whether openjanitor.exe is running (tasklist names it when it is). */
function isRunning() {
  const list = execFileSync('tasklist', ['/FI', 'IMAGENAME eq openjanitor.exe', '/NH'], { encoding: 'utf8' })
  return list.toLowerCase().includes('openjanitor.exe')
}

function expect(ok, what) {
  if (!ok) throw new Error(`FAILED: ${what}`)
  console.log(`ok    ${what}`)
}

const installed = JSON.parse(machine('installed'))
expect(fs.existsSync(installed.exe ?? ''), `the app is installed (${installed.exe})`)

check('seed')

let cdp
let app
try {
  // Without administrator rights, like a person starts it, which start-app
  // checks; WebView2's policy opens the DevTools port (machine.ps1 prepare).
  console.log('[e2e] Starting the installed app')
  check('start-app')
  cdp = await connect({ port: PORT, gone: () => (isRunning() ? null : 'The app exited before its window opened') })
  app = new App(cdp, outDir)
  await app.ready()
  await app.shot('started')

  // A first run of the release build: English (the runner's language), the
  // version being tested, and not test mode.
  expect((await app.sidebar()).includes('Settings'), 'the app speaks English, like Windows here')
  await app.go('Settings')
  await app.waitForText(`OpenJanitor ${installed.version}`)
  const settings = await app.text()
  expect(!settings.includes('Test mode'), 'it cleans for real (not test mode)')
  expect(await app.hasButton('Third-party licenses'), 'the third-party licenses ship with it')
  await app.shot('settings')

  // 1. Delete: the user's temporary files, Windows' own (through the
  // elevated helper), and the Recycle Bin.
  await app.scan()
  await app.shot('scanned')
  const admin = await app.checkWithAdminIfOffered()
  app.log(`Check with admin rights: ${admin}`)
  expect(admin === 'completed', 'the app offers to check with admin rights, and the helper does it')
  await app.shot('admin-checked')

  await app.select(RESULTS, ['Temporary files', 'User temporary files', 'oj-e2e-user'])
  await app.select(RESULTS, ['Temporary files', 'System temporary files', 'oj-e2e-system'])
  await app.select(RESULTS, ['Recycle Bin'])
  await app.shot('selected')
  const summary = await app.clean()
  await app.shot('cleaned')
  app.log(`Summary: ${summary.replace(/\s+/g, ' ').slice(0, 800)}`)
  expect(summary.includes('Cleanup finished'), 'the cleanup finishes')
  expect(/3 files deleted permanently/.test(summary), 'it deletes the 3 files')
  expect(/Emptied the Recycle Bin on drive C:/.test(summary), 'it empties the Recycle Bin')
  expect(!/left alone/.test(summary), 'nothing is left alone')
  check('check-cleanup')

  // 2. Quarantine: with "Always use the quarantine", low-risk files go to
  // quarantine; restore one, delete the other for good.
  await app.setSwitch('Always use the quarantine', true)
  check('seed-quarantine')
  await app.scan()
  await app.checkWithAdminIfOffered()
  await app.select(RESULTS, ['Temporary files', 'User temporary files', 'oj-e2e-quarantine'])
  const quarantined = await app.clean()
  await app.shot('quarantined')
  expect(/2 files in quarantine/.test(quarantined), 'the 2 files go to quarantine')
  check('check-quarantined')

  await app.go('Quarantine')
  await app.waitForText('in quarantine')
  await app.expandAll(QUARANTINE)
  await app.shot('quarantine')
  await app.selectAnywhere(QUARANTINE, 'keep.txt')
  await app.click('Restore')
  await app.waitForText('Restored 1 file to where it came from.')
  check('check-restored')

  await app.expandAll(QUARANTINE)
  await app.selectAnywhere(QUARANTINE, 'drop.txt')
  await app.click('Delete now…')
  await app.confirmDialog(['Delete permanently'])
  await app.waitForText('Deleted 1 file for good')
  await app.shot('quarantine-emptied')
  check('check-quarantine-empty')

  // 3. History: the real cleanups count, and the quarantine's restore and
  // deletion are there.
  await app.go('History')
  await app.waitForText('Restored from quarantine')
  const history = await app.text()
  expect(history.includes('Deleted from quarantine'), 'the history shows the deletion from quarantine')
  expect(!history.includes('Nothing freed yet'), 'the history counts the space freed')
  expect(!history.includes('Test run'), 'no entry is a test run')
  await app.shot('history')

  // 4. Language: switch to Brazilian Portuguese, at once.
  await app.go('Settings')
  await app.choose('App language', 'Português (Brasil)')
  await cdp.waitFor(`[...document.querySelectorAll('nav button, nav a')].some((b) => b.textContent.trim() === 'Configurações')`, {
    what: 'the Portuguese sidebar',
  })
  expect((await cdp.evaluate('document.documentElement.lang')) === 'pt-BR', 'the page is in Brazilian Portuguese')
  await app.shot('portuguese')
} catch (error) {
  console.error(`[e2e] ${error.message}`)
  await app?.shot('failure').catch(() => {})
  fs.writeFileSync(path.join(outDir, 'failure.txt'), `${error.stack}\n\n${(await app?.text().catch(() => '')) ?? ''}`)
  // What the machine looked like: processes, the DevTools port, WebView2,
  // recent application errors, and the screen.
  try {
    check('diagnose')
  } catch (diagnosis) {
    console.error(`[e2e] Couldn't diagnose: ${diagnosis.message}`)
  }
  process.exitCode = 1
} finally {
  cdp?.close()
  check('stop-app')
}
