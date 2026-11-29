// A minimal Chrome DevTools Protocol client for OpenJanitor's WebView2 window
// (D38). The app exposes the protocol when started with
// WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>.
// Needs Node 22 or later (built-in fetch and WebSocket); no dependencies.
import fs from 'node:fs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The app's page: the installed app (tauri.localhost) or `npm run dev` (localhost:1420). */
const isAppPage = (target) =>
  target.type === 'page' && (target.url.includes('tauri.localhost') || target.url.includes('localhost:1420'))

/**
 * Connects to the app's page. `gone()` can report that the app has exited
 * (as a message), so waiting stops at once.
 */
export async function connect({ port = 9222, timeout = 120_000, gone = () => null } = {}) {
  const start = Date.now()
  let page
  let last = 'nothing is listening'
  while (!page) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      page = targets.find(isAppPage)
      last = `pages: ${JSON.stringify(targets.map((target) => `${target.type} ${target.url}`))}`
    } catch (error) {
      last = error.cause?.code ?? error.message
    }
    if (page) break
    const exited = gone()
    if (exited) throw new Error(exited)
    if (Date.now() - start > timeout) throw new Error(`No OpenJanitor window on port ${port} (${last})`)
    await sleep(500)
  }

  const socket = new WebSocket(page.webSocketDebuggerUrl)
  const pending = new Map()
  let lastId = 0
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  }
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++lastId
      pending.set(id, resolve)
      socket.send(JSON.stringify({ id, method, params }))
    })

  /** Runs `expression` in the page and returns its (JSON) value. */
  const evaluate = async (expression) => {
    const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    const failure = reply.result?.exceptionDetails
    if (failure) throw new Error(failure.exception?.description ?? failure.text)
    return reply.result?.result?.value
  }

  /** Waits until `expression` is truthy in the page, and returns its value. */
  const waitFor = async (expression, { timeout = 30_000, what = expression } = {}) => {
    const until = Date.now() + timeout
    for (;;) {
      const value = await evaluate(expression)
      if (value) return value
      if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`)
      await sleep(250)
    }
  }

  const screenshot = async (file) => {
    const reply = await send('Page.captureScreenshot', { format: 'png' })
    if (reply.result?.data) fs.writeFileSync(file, Buffer.from(reply.result.data, 'base64'))
  }

  return { evaluate, waitFor, screenshot, sleep, close: () => socket.close() }
}
