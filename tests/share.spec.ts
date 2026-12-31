import { expect, test } from '@playwright/test'
import { makeFrom, openSample, touch } from './helpers.ts'

const wish = '<script>alert(1)</script> Happy 2027'

test('send a sky, open it fresh, find the wish, take it down', async ({ page, browser, request }) => {
  await openSample(page)
  await makeFrom(page, 'fixtures/synthetic-show.webm')
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await expect(page.getByText('Anyone with the link can see and hear this sky. It disappears after 30 days.')).toBeVisible()
  await page.getByTestId('wish-input').fill(wish)
  await page.getByRole('button', { name: 'Make the link' }).click()
  const link = await page.getByTestId('link').inputValue({ timeout: 60_000 })
  expect(link).toMatch(/\/s\/[A-Za-z0-9_-]{22}$/)

  const friend = await (await browser.newContext()).newPage()
  let alerted = false
  friend.on('dialog', () => { alerted = true })
  await friend.goto(link)
  await expect(friend.getByRole('heading', { name: 'One of them is hiding something for you.' })).toBeVisible({ timeout: 20_000 })
  await expect(friend.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  const n = await friend.locator('.spot').count()
  expect(n).toBeGreaterThanOrEqual(5)
  let tries = 0
  while (tries < n && !(await friend.getByTestId('wish').isVisible())) { await friend.locator('.spot').nth(tries).focus(); await friend.keyboard.press('Enter'); tries++; await friend.waitForTimeout(150) }
  await expect(friend.getByTestId('wish')).toHaveText(wish)
  await expect(friend.getByTestId('wish-kept')).toContainText(`Found it on try ${tries}.`)
  expect(alerted).toBe(false)

  const id = link.split('/').pop()!
  expect((await request.delete(`/api/sky/${id}`)).status()).toBe(403)
  expect((await request.delete(`/api/sky/${id}`, { headers: { 'x-delete-key': 'A'.repeat(32) } })).status()).toBe(403)
  // Closing and opening again keeps the link and the way to take it down.
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await expect(page.getByTestId('link')).toHaveValue(link)
  // After a change the old link is called old, never offered as the new one.
  await page.getByRole('button', { name: 'Close' }).click()
  await page.locator('.spot').first().focus()
  await page.keyboard.press('Delete')
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await expect(page.getByText('You changed this sky.')).toBeVisible()
  await expect(page.getByTestId('link')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Bring back' }).click()
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await page.getByRole('button', { name: 'Take this sky down' }).click()
  await expect(page.getByText('Taken down. The link no longer works.')).toBeVisible()
  await friend.reload()
  await expect(friend.getByText('This sky has faded.')).toBeVisible()
  await touch(page, 0).catch(() => {})
})

test('the server refuses anything that is not a proper sky', async ({ request }) => {
  const post = (data: Buffer) => request.post('/api/sky', { data, headers: { 'content-type': 'application/octet-stream' } })
  expect((await post(Buffer.from('<html>hello</html>'))).status()).toBe(400)
  expect((await post(Buffer.alloc(4 * 1024 * 1024 + 10, 1))).status()).toBe(413)
  expect((await post(Buffer.concat([Buffer.from('AGLOW1'), Buffer.from([0, 0, 0, 2]), Buffer.from('{}')]))).status()).toBe(400)
  expect((await request.get('/s/this-id-does-not-exist')).status()).toBe(404)
})

test('no connection: honest words and no link', async ({ page, context }) => {
  await openSample(page)
  await makeFrom(page, 'fixtures/synthetic-show.webm')
  await page.getByRole('button', { name: 'Send this sky' }).click()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Make the link' }).click()
  await expect(page.getByText("The link couldn't be made. You can still send the photo.")).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('link')).toHaveCount(0)
})
