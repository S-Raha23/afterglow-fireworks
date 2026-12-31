// Runs against the live site. It makes one sky from a test video, opens it like a friend would, and takes it down again.
import { expect, test } from '@playwright/test'
import { change, makeFrom, openSample, pixels, touch } from './helpers.ts'

test('live: the opening sky loads and a touched firework explodes', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await openSample(page)
  await page.waitForTimeout(5500)
  const before = await pixels(page, 1)
  await touch(page, 1)
  await page.waitForTimeout(350)
  expect(change(before, await pixels(page, 1))).toBeGreaterThan(4)
  expect(errors).toEqual([])
})

test('live: send, preview picture, friend finds the wish, take down', async ({ page, browser, request }) => {
  await openSample(page)
  await makeFrom(page, 'fixtures/synthetic-show.webm')
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await page.getByTestId('wish-input').fill('Happy 2027 <b>friend</b>')
  await page.getByRole('button', { name: 'Make the link' }).click()
  const link = await page.getByTestId('link').inputValue({ timeout: 60_000 })
  try {
    const html = await (await request.get(link)).text()
    const image = html.match(/property="og:image" content="([^"]+)"/)?.[1]
    expect(image).toMatch(/^https:\/\/.+\.jpg$/)
    const picture = await request.get(image!)
    expect(picture.status()).toBe(200)
    expect(picture.headers()['content-type']).toContain('image/jpeg')

    const friend = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
    await friend.goto(link)
    await expect(friend.locator('.spot').first()).toBeAttached({ timeout: 30_000 })
    const n = await friend.locator('.spot').count()
    for (let i = 0; i < n && !(await friend.getByTestId('wish').isVisible()); i++) { await friend.locator('.spot').nth(i).focus(); await friend.keyboard.press('Enter'); await friend.waitForTimeout(200) }
    await expect(friend.getByTestId('wish')).toHaveText('Happy 2027 <b>friend</b>')
  } finally {
    await page.getByRole('button', { name: 'Take this sky down' }).click()
    await expect(page.getByText('Taken down. The link no longer works.')).toBeVisible({ timeout: 20_000 })
  }
  expect((await request.get(link)).status()).toBe(404)
})

test('live: a wrong link says so', async ({ page }) => {
  await page.goto('/s/aaaaaaaaaaaaaaaaaaaaaa')
  await expect(page.getByText('This sky has faded.')).toBeVisible()
})
