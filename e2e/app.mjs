// What a person does in OpenJanitor's window, through the DevTools protocol
// (D38). Elements are found the way people find them: by their visible text
// and accessible names, in English.
import path from 'node:path'

// Functions below that take `tree` run inside the page, so each one is
// self-contained.

/** Finds a row of a results tree by the names along its path, and acts on it. */
function treeRow(tree, names, action) {
  const group = document.querySelector(`[role=group][aria-label=${JSON.stringify(tree)}]`)
  if (!group) return { error: `no "${tree}" tree` }
  const rows = [...group.children]
  const depth = (row) => parseFloat(row.style.paddingLeft) || 0
  const nameOf = (row) => row.querySelector('[data-row-name] [title]')?.getAttribute('title') ?? null
  let start = 0
  let end = rows.length
  let parentDepth = -1
  let index = -1
  for (const name of names) {
    index = -1
    for (let i = start; i < end; i++) {
      if (rows[i].hasAttribute('data-node-id') && nameOf(rows[i]) === name) {
        index = i
        break
      }
    }
    if (index < 0) {
      const inside = rows.slice(start, end).filter((row) => depth(row) > parentDepth)
      const more = inside.map((row) => row.querySelector('button')).find((b) => /^Show .* more$/.test(b?.textContent.trim() ?? ''))
      if (action === 'more' && more) more.click()
      return { found: false, loading: inside.some((row) => row.textContent.includes('Loading…')), more: !!more }
    }
    parentDepth = depth(rows[index])
    start = index + 1
    end = rows.length
    for (let j = start; j < rows.length; j++) {
      if (depth(rows[j]) <= parentDepth) {
        end = j
        break
      }
    }
  }
  const row = rows[index]
  const toggle = row.querySelector('button[aria-expanded]')
  const box = row.querySelector('[role=checkbox]')
  if (action === 'expand' && toggle?.getAttribute('aria-expanded') === 'false') toggle.click()
  if (action === 'select' && box && box.getAttribute('aria-checked') !== 'true') box.click()
  return { found: true, expanded: toggle?.getAttribute('aria-expanded') === 'true', checked: box?.getAttribute('aria-checked') }
}

function clickButton(text, inDialog) {
  const scope = inDialog ? document.querySelector('[role=alertdialog]') : document
  const button = [...(scope?.querySelectorAll('button') ?? [])].find(
    (b) => b.textContent.trim() === text && b.getClientRects().length > 0,
  )
  if (!button) throw new Error(`No "${text}" button`)
  if (button.disabled) throw new Error(`The "${text}" button is turned off`)
  button.click()
  return true
}

function hasButton(text) {
  return [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === text && b.getClientRects().length > 0 && !b.disabled)
}

function visibleText() {
  return [document.querySelector('main'), document.querySelector('[role=alertdialog]')]
    .map((element) => element?.innerText ?? '')
    .join('\n')
}

export class App {
  constructor(cdp, outDir) {
    this.cdp = cdp
    this.outDir = outDir
    this.shots = 0
  }

  call(fn, ...args) {
    return this.cdp.evaluate(`(${fn})(...${JSON.stringify(args)})`)
  }

  until(fn, args, options) {
    return this.cdp.waitFor(`(${fn})(...${JSON.stringify(args)})`, options)
  }

  log(message) {
    console.log(`[e2e] ${message}`)
  }

  async shot(name) {
    await this.cdp.sleep(400)
    this.shots += 1
    await this.cdp.screenshot(path.join(this.outDir, `${String(this.shots).padStart(2, '0')}-${name}.png`))
  }

  text() {
    return this.call(visibleText)
  }

  async waitForText(text, timeout = 30_000) {
    await this.until((t) => window.__ojVisibleText().includes(t), [text], { timeout, what: `"${text}"` })
  }

  async ready() {
    await this.cdp.waitFor(`!!document.querySelector('nav')`, { timeout: 120_000, what: 'the app window' })
    // The screen and any open dialog, for waiting on what they say.
    await this.cdp.evaluate(`window.__ojVisibleText = ${visibleText}; true`)
  }

  async go(label) {
    await this.call((name) => {
      const link = [...document.querySelectorAll('nav button, nav a')].find((b) => b.textContent.trim() === name)
      if (!link) throw new Error(`No "${name}" in the sidebar`)
      link.click()
      return true
    }, label)
    await this.cdp.sleep(500)
  }

  click(text, { inDialog = false } = {}) {
    return this.call(clickButton, text, inDialog)
  }

  hasButton(text) {
    return this.call(hasButton, text)
  }

  /** Runs a scan from the Clean screen and waits for its results. */
  async scan() {
    await this.go('Clean')
    await this.click((await this.hasButton('Scan again')) ? 'Scan again' : 'Scan')
    await this.cdp.sleep(500)
    await this.cdp.waitFor(
      `!document.querySelector('[aria-label="Scan progress"]') && [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Scan again' && !b.disabled)`,
      { timeout: 300_000, what: 'the scan to finish' },
    )
  }

  /** "Check with admin rights", when the scan offers it. */
  async checkWithAdminIfOffered() {
    if (!(await this.hasButton('Check with admin rights'))) return 'not offered'
    await this.click('Check with admin rights')
    await this.until(
      () =>
        // Not just "couldn't": the results' own note says "Couldn't fully check".
        /Checked with administrator rights|Administrator permission was declined|The check was stopped|The scan couldn't finish/.test(
          window.__ojVisibleText(),
        ),
      [],
      { timeout: 300_000, what: 'the admin check to finish' },
    )
    const text = await this.text()
    return text.includes('Checked with administrator rights') ? 'completed' : text
  }

  /** Expands the tree down to `names` (a path of row names) and returns the last row's state. */
  async reveal(tree, names, { timeout = 60_000 } = {}) {
    const until = Date.now() + timeout
    for (let i = 0; i < names.length; i++) {
      const sofar = names.slice(0, i + 1)
      for (;;) {
        const row = await this.call(treeRow, tree, sofar, 'more')
        if (row.error) throw new Error(row.error)
        if (row.found) break
        if (Date.now() > until) throw new Error(`"${sofar.join(' > ')}" isn't in the "${tree}" tree`)
        await this.cdp.sleep(row.more ? 800 : 300)
      }
      if (i < names.length - 1) {
        await this.call(treeRow, tree, sofar, 'expand')
        await this.cdp.sleep(300)
      }
    }
    return this.call(treeRow, tree, names, 'find')
  }

  /** Ticks the checkbox of the row at `names`. */
  async select(tree, names) {
    await this.reveal(tree, names)
    const row = await this.call(treeRow, tree, names, 'select')
    await this.cdp.sleep(200)
    const after = await this.call(treeRow, tree, names, 'find')
    if (after.checked !== 'true') throw new Error(`Couldn't select "${names.join(' > ')}" (${JSON.stringify(row)})`)
  }

  /** Expands every row of a tree. */
  async expandAll(tree) {
    for (let round = 0; round < 20; round++) {
      const clicked = await this.call((label) => {
        const group = document.querySelector(`[role=group][aria-label=${JSON.stringify(label)}]`)
        const closed = [...(group?.querySelectorAll('button[aria-expanded="false"]') ?? [])]
        closed.forEach((button) => button.click())
        return closed.length
      }, tree)
      if (clicked === 0) return
      await this.cdp.sleep(800)
    }
  }

  /** Ticks the first row of a tree named `name`, wherever it is. */
  async selectAnywhere(tree, name) {
    const done = await this.call(
      (label, wanted) => {
        const group = document.querySelector(`[role=group][aria-label=${JSON.stringify(label)}]`)
        const row = [...(group?.children ?? [])].find(
          (r) => r.querySelector('[data-row-name] [title]')?.getAttribute('title') === wanted,
        )
        const box = row?.querySelector('[role=checkbox]')
        if (!box) return false
        if (box.getAttribute('aria-checked') !== 'true') box.click()
        return true
      },
      tree,
      name,
    )
    if (!done) throw new Error(`No "${name}" in the "${tree}" tree`)
    await this.cdp.sleep(200)
  }

  /** Confirms the review dialog that's open, ticking "I understand…" if it asks. */
  async confirmDialog(confirmLabels) {
    await this.cdp.waitFor(`!!document.querySelector('[role=alertdialog]')`, { what: 'the dialog' })
    await this.call(() => {
      const box = document.querySelector('[role=alertdialog] [role=checkbox]')
      if (box && box.getAttribute('aria-checked') !== 'true') box.click()
      return true
    })
    await this.cdp.sleep(300)
    const label = await this.call((labels) => {
      const buttons = [...document.querySelectorAll('[role=alertdialog] button')]
      return labels.find((l) => buttons.some((b) => b.textContent.trim() === l)) ?? null
    }, confirmLabels)
    if (!label) throw new Error(`The dialog has none of ${confirmLabels.join(', ')}`)
    await this.click(label, { inDialog: true })
  }

  /** Clean… → review → confirm; returns the summary's text. */
  async clean() {
    await this.click('Clean…')
    await this.cdp.waitFor(`!!document.querySelector('[role=alertdialog]')`, { what: 'the review dialog' })
    await this.shot('review')
    const review = await this.call(() => document.querySelector('[role=alertdialog]')?.innerText ?? '')
    this.log(`Review: ${review.replace(/\s+/g, ' ')}`)
    await this.confirmDialog(['Delete permanently', 'Move to quarantine', 'Delete and quarantine'])
    await this.until(
      () => /Cleanup finished|Cleanup stopped|Test run finished/.test(window.__ojVisibleText()),
      [],
      { timeout: 600_000, what: 'the cleanup summary' },
    )
    return this.text()
  }

  /** Sets a switch on the Settings screen, by its label. */
  async setSwitch(label, on) {
    await this.go('Settings')
    await this.call(
      (name, wanted) => {
        const text = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === name)
        const control = text && document.getElementById(text.htmlFor)
        if (!control) throw new Error(`No "${name}" switch`)
        if ((control.getAttribute('aria-checked') === 'true') !== wanted) control.click()
        return true
      },
      label,
      on,
    )
    await this.waitForText('Saved')
  }

  /** Picks a choice on the Settings screen, by its group's name and its own. */
  async choose(group, choice) {
    await this.call(
      (groupName, choiceName) => {
        const radios = [...document.querySelectorAll('[role=radiogroup]')].find(
          (g) => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent === groupName,
        )
        const radio = [...(radios?.querySelectorAll('[role=radio]') ?? [])].find((r) => r.textContent.trim() === choiceName)
        if (!radio) throw new Error(`No "${choiceName}" in "${groupName}"`)
        radio.click()
        return true
      },
      group,
      choice,
    )
  }

  /** The labels in the sidebar. */
  sidebar() {
    return this.call(() => [...document.querySelectorAll('nav button, nav a')].map((b) => b.textContent.trim()))
  }
}
