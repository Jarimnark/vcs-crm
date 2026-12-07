// Visual + console-error smoke harness.
// Runs headless Chromium against a running dev server (default: 3000),
// hits a URL list at desktop + phone widths, saves screenshots,
// and fails if any page had a console error or an HTTP 4xx/5xx status.
//
// Usage: `npm run smoke` (assumes `npm run dev` is already running).

import { chromium, type ConsoleMessage, type Response } from '@playwright/test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000'
const OUT = path.resolve(process.cwd(), 'smoke-output')

type Viewport = { name: string; width: number; height: number }
const VIEWPORTS: Viewport[] = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]

// Add routes here as slices land. Each is public (no sign-in required) for now.
const ROUTES: { path: string; label: string }[] = [
  { path: '/dev/showcase', label: 'dev-showcase' },
  { path: '/dev/shell', label: 'dev-shell' },
  { path: '/dev/forms', label: 'dev-forms' },
  { path: '/dev/forms?open=1', label: 'dev-forms-sheet' },
]

type Issue = { route: string; viewport: string; kind: 'console' | 'http'; detail: string }

async function main() {
  if (existsSync(OUT)) await rm(OUT, { recursive: true })
  await mkdir(OUT, { recursive: true })

  const browser = await chromium.launch()
  const issues: Issue[] = []

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
      const page = await context.newPage()

      for (const r of ROUTES) {
        const url = BASE + r.path

        const consoleErrors: string[] = []
        const onConsole = (msg: ConsoleMessage) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text())
        }
        page.on('console', onConsole)

        let response: Response | null = null
        try {
          response = await page.goto(url, { waitUntil: 'networkidle', timeout: 20000 })
        } catch (err) {
          issues.push({ route: r.path, viewport: vp.name, kind: 'http', detail: String(err) })
        }

        const status = response?.status() ?? 0
        if (status >= 400) {
          issues.push({ route: r.path, viewport: vp.name, kind: 'http', detail: `HTTP ${status}` })
        }

        const file = path.join(OUT, `${r.label}.${vp.name}.png`)
        await page.screenshot({ path: file, fullPage: true })
        console.log(`  · ${vp.name.padEnd(8)} ${r.path.padEnd(28)} ${status || '---'}  ${file}`)

        for (const text of consoleErrors) {
          issues.push({ route: r.path, viewport: vp.name, kind: 'console', detail: text })
        }
        page.off('console', onConsole)
      }

      await context.close()
    }
  } finally {
    await browser.close()
  }

  const report = {
    base: BASE,
    routes: ROUTES.length,
    viewports: VIEWPORTS.map((v) => v.name),
    issues,
    passed: issues.length === 0,
  }
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2))

  console.log('')
  if (report.passed) {
    console.log(`✓ smoke passed — ${ROUTES.length} routes × ${VIEWPORTS.length} viewports, ${issues.length} issues`)
    console.log(`  screenshots → ${OUT}`)
  } else {
    console.log(`✗ smoke found ${issues.length} issue(s):`)
    for (const i of issues) {
      console.log(`  [${i.kind}] ${i.viewport} ${i.route} — ${i.detail}`)
    }
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
