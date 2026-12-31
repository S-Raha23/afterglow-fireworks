import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { change, makeFrom, openSample, pixels, touch } from './helpers.ts'

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e }) })

test('the opening sky is ready fast, and a touched firework explodes and settles', async ({ page }) => {
  const t0 = Date.now()
  await openSample(page)
  expect(Date.now() - t0).toBeLessThan(4000)
  await page.waitForTimeout(5500) // the greeting replay has ended
  const before = await pixels(page, 1)
  await touch(page, 1)
  await page.waitForTimeout(350)
  expect(change(before, await pixels(page, 1))).toBeGreaterThan(4)
  await page.waitForTimeout(5000)
  expect(change(before, await pixels(page, 1))).toBeLessThan(0.5)
})

test('keyboard: Tab reaches a firework, Enter replays it, F plays the finale', async ({ page }) => {
  await openSample(page)
  await page.waitForTimeout(5500)
  await page.keyboard.press('Tab')
  const focused = page.locator('.spot:focus')
  await expect(focused).toHaveAttribute('aria-label', /^Firework 1 of \d+, \d+ seconds? in$/)
  const before = await pixels(page, 0)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(350)
  expect(change(before, await pixels(page, 0))).toBeGreaterThan(2)
  // Reaching every firework by keyboard must never slide the photo.
  for (const spot of await page.locator('.spot').all()) await spot.focus()
  expect(await page.getByTestId('living').evaluate((e) => e.scrollTop + e.scrollLeft)).toBe(0)
  await page.waitForTimeout(5000)
  await page.keyboard.press('f')
  await page.waitForTimeout(500)
  expect(change(before, await pixels(page, 0))).toBeGreaterThan(2)
})

test('see how it was made ends in the living photo, and its counts match', async ({ page }) => {
  await openSample(page)
  const n = await page.locator('.spot').count()
  await page.getByRole('button', { name: 'See how it was made' }).click()
  await expect(page.getByText(/^Found \d+ bursts of light$/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Keeping the ones that shine best')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('living')).toBeVisible({ timeout: 25_000 })
  await expect(page.locator('.spot')).toHaveCount(n)
})

for (const file of ['synthetic-show.webm', 'synthetic-handheld.webm']) {
  test(`${file} becomes a photo with at least 5 fireworks, and nothing leaves the device`, async ({ page }) => {
    await openSample(page)
    const sent: string[] = []
    page.on('request', (r) => { if (r.method() !== 'GET' || r.postData()) sent.push(r.url()) })
    await makeFrom(page, `fixtures/${file}`)
    expect(await page.locator('.spot').count()).toBeGreaterThanOrEqual(5)
    await expect(page.getByText('metres')).toHaveCount(0)
    expect(sent).toEqual([])
    const [photo] = await Promise.all([page.waitForEvent('download'), (async () => { await page.getByRole('button', { name: 'Save' }).click(); await page.getByRole('button', { name: 'Save photo' }).click() })()])
    expect(photo.suggestedFilename()).toBe('afterglow.png')
  })
}

test('my photo: remove and bring back, before and after, spread', async ({ page }) => {
  await openSample(page)
  await makeFrom(page, 'fixtures/synthetic-show.webm')
  const n = await page.locator('.spot').count()
  await page.locator('.spot').first().focus()
  await page.keyboard.press('Delete')
  await expect(page.locator('.spot')).toHaveCount(n - 1)
  await expect(page.getByTestId('made')).toContainText(`${n - 1} real moments`)
  await page.getByRole('button', { name: 'Bring back' }).click()
  await expect(page.locator('.spot')).toHaveCount(n)
  await page.getByRole('button', { name: 'Compare' }).click()
  await expect(page.getByText('Best single moment')).toBeVisible()
  await page.getByRole('button', { name: 'Done comparing' }).click()
  await page.getByRole('button', { name: 'Spread the sky' }).click()
  await expect(page.getByText('Rearranged. These fireworks really happened, but not in these spots.')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Use my video' })).toBeVisible()
})

test('plain words when something is wrong', async ({ page }) => {
  await openSample(page)
  await page.getByTestId('file').setInputFiles({ name: 'party.mp4', mimeType: 'video/mp4', buffer: Buffer.from('this is only text, not a video at all') })
  await expect(page.getByText("That file doesn't seem to be a video.")).toBeVisible({ timeout: 20_000 })
  await page.getByTestId('file').setInputFiles('fixtures/short.webm')
  await expect(page.getByText('We need at least a few seconds of sky.')).toBeVisible({ timeout: 20_000 })
  // The same video, but naming a codec that no browser knows.
  const strange = Buffer.from(readFileSync('fixtures/synthetic-show.mp4').toString('latin1').replaceAll('avc1', 'zzz1'), 'latin1')
  await page.getByTestId('file').setInputFiles({ name: 'strange.mp4', mimeType: 'video/mp4', buffer: strange })
  await expect(page.getByText(/This browser can't open that video/)).toBeVisible({ timeout: 20_000 })
})

test('fits every width without sideways scrolling', async ({ page }) => {
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h })
    await openSample(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const box = (await page.getByRole('button', { name: 'Use my video' }).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(h)
  }
})

test('a video that the phone stored sideways comes out upright', async ({ page }) => {
  await openSample(page)
  await makeFrom(page, 'fixtures/sideways.mp4')
  const shape = await page.getByTestId('sky').getAttribute('aria-label')
  expect(shape).toMatch(/^One photo with \d+ fireworks from one video$/)
  await page.getByRole('button', { name: 'Save' }).click()
  const [photo] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save photo' }).click()])
  const png = readFileSync(await photo.path())
  expect(png.readUInt32BE(20)).toBeGreaterThan(png.readUInt32BE(16)) // taller than wide
})

test('a finished sky is never lost to a bad file, a stopped video or going back', async ({ page }) => {
  await openSample(page)
  await makeFrom(page, 'fixtures/synthetic-show.webm')
  const n = await page.locator('.spot').count()
  const mine = async () => { await expect(page.getByTestId('made')).toBeVisible(); await expect(page.locator('.spot')).toHaveCount(n) }
  await page.getByTestId('file').setInputFiles({ name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('only text') })
  await expect(page.getByText("That file doesn't seem to be a video.")).toBeVisible({ timeout: 20_000 })
  await mine()
  // An edit stays too, however the person leaves and comes back.
  await page.locator('.spot').first().focus()
  await page.keyboard.press('Delete')
  const fewer = async () => { await expect(page.getByTestId('made')).toBeVisible(); await expect(page.locator('.spot')).toHaveCount(n - 1) }
  await fewer()
  await page.getByTestId('file').setInputFiles('fixtures/synthetic-handheld.webm')
  await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Stop' }).last().click()
  await fewer()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Use my video' })).toBeVisible()
  await page.goForward()
  await fewer()
})

test('going back while a first video is being made stays on the site', async ({ page }) => {
  await openSample(page)
  await page.getByTestId('file').setInputFiles('fixtures/synthetic-show.webm')
  await expect(page.getByTestId('making')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Use my video' })).toBeVisible()
})

test('a phone held sideways still shows the privacy line, the credit and the notice before sending', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await openSample(page)
  await expect(page.getByText('Your video stays on your device.')).toBeInViewport()
  await expect(page.getByText('CC BY 4.0')).toBeInViewport()
  await makeFrom(page, 'fixtures/synthetic-show.webm')
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await expect(page.getByText('Anyone with the link can see and hear this sky.')).toBeInViewport()
})

for (const name of ['The big finale', 'Over the trees']) test(`no video of your own: ${name} becomes a sky you can send`, async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Try one of ours' }).click()
  await page.getByRole('button', { name }).click()
  // The whole video comes first, from start to end, and only then the making.
  const video = page.getByTestId('original').locator('video')
  await expect(video).toBeVisible({ timeout: 20_000 })
  const seen = await video.evaluate((v: HTMLVideoElement) => new Promise<{ end: number; length: number; jumps: number }>((ok) => {
    let jumps = 0
    v.addEventListener('seeking', () => jumps++)
    v.addEventListener('ended', () => ok({ end: v.currentTime, length: v.duration, jumps }))
  }))
  expect(seen.length).toBeGreaterThan(12)
  expect(seen.end).toBeGreaterThan(seen.length - 0.1)
  expect(seen.jumps).toBe(0)
  await expect(page.getByTestId('making')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('made')).toBeVisible({ timeout: 120_000 })
  expect(await page.locator('.spot').count()).toBeGreaterThanOrEqual(4)
  await expect(page.getByRole('button', { name: 'Send this sky' })).toBeVisible()
})

test('Home is on every screen, and the finished sky waits for you', async ({ page }) => {
  const home = page.getByRole('button', { name: 'Home' }), opening = page.getByRole('button', { name: 'Use my video' })
  await openSample(page)
  await expect(home).toHaveCount(0)
  await page.getByRole('button', { name: 'See how it was made' }).click()
  await home.click()
  await expect(opening).toBeVisible()
  await page.getByRole('button', { name: 'Try one of ours' }).click()
  await page.getByRole('button', { name: 'The big finale' }).click()
  await expect(page.getByTestId('original')).toBeVisible({ timeout: 20_000 })
  await home.click()
  await expect(opening).toBeVisible()
  await page.getByTestId('file').setInputFiles('fixtures/synthetic-handheld.webm')
  await expect(page.getByTestId('making')).toBeVisible()
  await home.click()
  await expect(opening).toBeVisible()
  await expect(page.getByTestId('original')).toHaveCount(0)
  await makeFrom(page, 'fixtures/synthetic-handheld.webm')
  const n = await page.locator('.spot').count()
  await home.click()
  await expect(opening).toBeVisible()
  await page.getByRole('button', { name: 'Back to my sky' }).click()
  await expect(page.getByRole('button', { name: 'Send this sky' })).toBeVisible()
  await expect(page.locator('.spot')).toHaveCount(n)
  await page.goto('/s/aaaaaaaaaaaaaaaaaaaaaa')
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(opening).toBeVisible()
})
