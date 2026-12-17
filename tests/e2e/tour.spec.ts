import { test, expect, type Page } from '@playwright/test'
import pg from 'pg'
import { login, seedEmail } from '../support/auth'

// The first sign-in tour starts once on Overview, can be skipped, and is replayed from Help, which
// also explains the screen you're on.
const tourDone = async (done: boolean) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    await db.query(
      `UPDATE users SET tour_completed_at = ${done ? 'now()' : 'NULL'} WHERE email = $1`,
      [seedEmail()],
    )
  } finally {
    await db.end()
  }
}
const completedAt = async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  try {
    const { rows } = await db.query(`SELECT tour_completed_at FROM users WHERE email = $1`, [
      seedEmail(),
    ])
    return rows[0]?.tour_completed_at as Date | null
  } finally {
    await db.end()
  }
}
const openHelp = async (page: Page) => {
  if (test.info().project.name === 'mobile') {
    await page.locator('.app-header__mobile-nav-toggler').click()
    await page.getByRole('button', { name: 'Help for this screen' }).click()
  } else await page.getByRole('button', { name: 'Help', exact: true }).click()
}

test('the tour starts once on first sign-in, can be skipped, and Help replays it @mobile', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await tourDone(false)
  try {
    await login(page)
    const tour = page.getByRole('dialog', { name: 'Welcome to your website workspace' })
    await expect(tour).toBeVisible()
    await expect(tour).toContainText('Step 1 of 7')
    await page.getByRole('button', { name: 'Next' }).click()
    const status = page.getByRole('dialog', { name: 'Edits, Preview, Live' })
    await expect(status).toContainText('Save to Preview captures the whole site')
    // The bar it explains is highlighted, and the page underneath still works.
    await expect(page.locator('.dos-tour__spot')).toHaveAttribute('data-shown', 'true')
    await page.screenshot({ path: testInfo.outputPath('tour.png') })
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(tour).toBeVisible()
    await page.getByRole('button', { name: 'Skip tour' }).click()
    await expect(page.locator('.dos-tour')).toHaveCount(0)
    await expect.poll(completedAt).not.toBeNull()
    // Not again.
    await page.reload()
    await expect(page.locator('.dos-home')).toBeVisible()
    await page.waitForTimeout(800)
    await expect(page.locator('.dos-tour')).toHaveCount(0)

    // Help explains the screen you're on, and replays the tour.
    await page.goto('/admin/collections/pages')
    await openHelp(page)
    const help = page.getByRole('dialog', { name: 'Help: Pages' })
    await expect(help).toContainText('Open page composer')
    await page.screenshot({ path: testInfo.outputPath('help.png') })
    await help.getByRole('button', { name: 'Take the tour' }).click()
    await expect(help).toHaveCount(0)
    await expect(
      page.getByRole('dialog', { name: 'Welcome to your website workspace' }),
    ).toBeVisible()
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Next' }).click()
    await expect(page.getByRole('dialog', { name: 'Help on every screen' })).toBeVisible()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('.dos-tour')).toHaveCount(0)
    // Escape closes Help.
    await openHelp(page)
    await expect(page.getByRole('dialog', { name: 'Help: Pages' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Help: Pages' })).toHaveCount(0)
  } finally {
    await tourDone(true)
  }
})
