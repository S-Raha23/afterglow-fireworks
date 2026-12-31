import { expect, type Page } from '@playwright/test'

export async function openSample(page: Page) {
  await page.goto('/')
  await expect(page.getByTestId('sky')).toBeVisible()
  await expect(page.locator('.spot').first()).toBeAttached()
}
/** Average brightness-independent difference helper: raw pixels of the photo around one firework. */
export const pixels = (page: Page, i: number) => page.evaluate((i) => {
  const s = document.querySelector<HTMLElement>(`[data-spot="${i}"]`)!, c = document.querySelector<HTMLCanvasElement>('[data-testid="sky"]')!
  const k = c.width / c.clientWidth, x = parseFloat(s.style.left), y = parseFloat(s.style.top)
  return [...c.getContext('2d')!.getImageData((x - 25) * k, (y - 25) * k, 50 * k, 50 * k).data]
}, i)
export const change = (a: number[], b: number[]) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length
export async function touch(page: Page, i: number) {
  const p = await page.evaluate((i) => { const s = document.querySelector<HTMLElement>(`[data-spot="${i}"]`)!; return { x: parseFloat(s.style.left), y: parseFloat(s.style.top) } }, i)
  await page.mouse.click(p.x, p.y)
}
export async function makeFrom(page: Page, file: string) {
  await page.getByTestId('file').setInputFiles(file)
  await expect(page.getByTestId('making')).toBeVisible()
  await expect(page.getByTestId('made')).toBeVisible({ timeout: 110_000 })
}
