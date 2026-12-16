// Visual + console-error smoke harness.
// Runs headless Chromium against a running dev server (default: 3000),
// hits a URL list at desktop + phone widths, saves screenshots,
// and fails if any page had a console error or an HTTP 4xx/5xx status.
//
// Usage: `npm run smoke` (assumes `npm run dev` is already running).
// With SMOKE_USER and SMOKE_PASS set it also signs in and visits the app's
// own pages. Horizontal overflow (a page wider than the window) fails too.

import { chromium, type ConsoleMessage, type Response } from '@playwright/test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000'
const OUT = path.resolve(process.cwd(), 'smoke-output')

type Viewport = { name: string; width: number; height: number }
const VIEWPORTS: Viewport[] = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 }, // compact rail (600–1023)
  { name: 'phone', width: 390, height: 844 },
]

// Public routes (no sign-in).
const ROUTES: { path: string; label: string; auth?: boolean }[] = [
  { path: '/dev/showcase', label: 'dev-showcase' },
  { path: '/dev/shell', label: 'dev-shell' },
  { path: '/dev/forms', label: 'dev-forms' },
  { path: '/dev/forms?open=1', label: 'dev-forms-sheet' },
  { path: '/dev/kit', label: 'dev-kit' },
  { path: '/dev/kit?open=sheet', label: 'dev-kit-sheet' },
  { path: '/dev/kit?open=full', label: 'dev-kit-full' },
  { path: '/dev/kit?open=wide', label: 'dev-kit-wide' },
  { path: '/dev/kit?open=confirm', label: 'dev-kit-confirm' },
  // Signed-in routes: only with SMOKE_USER / SMOKE_PASS.
  { path: '/tasks', label: 'tasks', auth: true },
  { path: '/projects', label: 'projects', auth: true },
  { path: '/projects/1', label: 'project', auth: true },
  { path: '/projects?status=open', label: 'projects-open', auth: true },
  { path: '/projects?new=1', label: 'project-new', auth: true },
  { path: '/projects/1?tab=quotations', label: 'project-quotations', auth: true },
  { path: '/projects/1?tab=tasks', label: 'project-tasks', auth: true },
  { path: '/projects/1?tab=meetings', label: 'project-meetings', auth: true },
  { path: '/projects/1?tab=documents', label: 'project-documents', auth: true },
  { path: '/projects/1?tab=orders', label: 'project-orders', auth: true },
  { path: '/projects/1?tab=history', label: 'project-history', auth: true },
  { path: '/projects/1?edit=1', label: 'project-edit', auth: true },
  { path: '/quotations/1', label: 'quotation', auth: true },
  { path: '/meetings', label: 'meetings', auth: true },
  { path: '/meetings?when=all', label: 'meetings-all', auth: true },
  { path: '/meetings/3', label: 'meeting', auth: true },
  { path: '/meetings?new=1', label: 'meeting-new', auth: true },
  { path: '/tasks/1', label: 'task', auth: true },
  { path: '/tasks/list', label: 'tasks-list', auth: true },
  { path: '/tasks?new=1', label: 'task-new', auth: true },
  { path: '/accounts', label: 'accounts', auth: true },
  { path: '/accounts/2', label: 'account', auth: true },
  { path: '/accounts?new=1', label: 'account-new', auth: true },
  { path: '/accounts?upload=1', label: 'document-new', auth: true },
  { path: '/accounts/2?tab=projects', label: 'account-projects', auth: true },
  { path: '/accounts/2?tab=tasks', label: 'account-tasks', auth: true },
  { path: '/accounts/2?tab=meetings', label: 'account-meetings', auth: true },
  { path: '/accounts/2?tab=documents', label: 'account-documents', auth: true },
  { path: '/accounts/2?edit=1', label: 'account-edit', auth: true },
  { path: '/reports', label: 'reports', auth: true },
  { path: '/reports/pipeline?owner=all', label: 'report-pipeline', auth: true },
  { path: '/reports/winloss?owner=all', label: 'report-winloss', auth: true },
  { path: '/reports/margin', label: 'report-margin', auth: true },
  { path: '/reports/activity?owner=all', label: 'report-activity', auth: true },
  { path: '/reports/followup?owner=all', label: 'report-followup', auth: true },
  { path: '/reports/spares?owner=all', label: 'report-spares', auth: true },
  { path: '/search?q=qa', label: 'search', auth: true },
  { path: '/search?q=qa&kind=project', label: 'search-kind', auth: true },
  { path: '/admin', label: 'admin', auth: true },
  { path: '/admin/users', label: 'admin-users', auth: true },
  { path: '/admin/picklists?kind=visit_type', label: 'admin-picklists', auth: true },
  { path: '/admin/snippets', label: 'admin-snippets', auth: true },
  { path: '/admin/company', label: 'admin-company', auth: true },
  { path: '/admin/audit', label: 'admin-audit', auth: true },
  { path: '/change-password', label: 'change-password', auth: true },
]
const USER = process.env.SMOKE_USER
const PASS = process.env.SMOKE_PASS

type Issue = { route: string; viewport: string; kind: 'console' | 'http' | 'overflow'; detail: string }

async function main() {
  if (existsSync(OUT)) await rm(OUT, { recursive: true })
  await mkdir(OUT, { recursive: true })

  const browser = await chromium.launch()
  const issues: Issue[] = []

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
      const page = await context.newPage()
      if (USER && PASS) {
        await page.goto(BASE + '/sign-in')
        await page.getByRole('textbox', { name: 'Email' }).fill(USER)
        await page.getByRole('textbox', { name: 'Password' }).fill(PASS)
        await page.getByRole('button', { name: 'Sign in' }).click()
        await page.waitForURL(/\/tasks/, { timeout: 20000 })
      }

      for (const r of ROUTES.filter((x) => !x.auth || (USER && PASS))) {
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

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        if (overflow > 0) {
          issues.push({ route: r.path, viewport: vp.name, kind: 'overflow', detail: `${overflow}px wider than the window` })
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
