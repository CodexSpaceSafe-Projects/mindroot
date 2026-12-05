import { expect, test } from '@playwright/test'
import { newMap, node } from './helpers'

test('export OPML and the HTML page; the page opens, zooms, and shows notes', async ({ page, context }) => {
  await newMap(page, '# Root\n- Alpha\n  - Alpha child\n- Beta')
  await node(page, 'Alpha').click()
  await page.getByRole('button', { name: '切换侧边栏' }).evaluate((b) => { if (b.getAttribute('aria-pressed') !== 'true') (b as HTMLElement).click() })
  await page.getByPlaceholder('记录详情、背景信息或链接…').fill('Secret note for alpha')
  await page.waitForTimeout(300)

  // OPML
  await page.getByRole('button', { name: '导出' }).first().click()
  await page.getByRole('button', { name: /OPML 大纲/ }).click()
  const [opml] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出 .opml' }).click()])
  expect(opml.suggestedFilename()).toBe('Root.opml')
  const opmlText = (await (await opml.createReadStream()).toArray()).join('')
  expect(opmlText).toContain('text="Alpha child"')
  expect(opmlText).toContain('_note="Secret note for alpha"')

  // HTML
  await page.getByRole('button', { name: '导出' }).first().click()
  await page.getByRole('button', { name: /网页/ }).click()
  const [html] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出 .html' }).click()])
  expect(html.suggestedFilename()).toBe('Root.html')
  const text = (await (await html.createReadStream()).toArray()).join('')

  // open the exported page on its own, with every network request blocked: it must not need any
  const viewer = await context.newPage()
  const requests: string[] = []
  await viewer.route('**/*', (r) => { requests.push(r.request().url()); return r.abort() })
  await viewer.setContent(text, { waitUntil: 'load' })
  await expect(viewer.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(viewer.getByRole('button', { name: '全部展开' })).toBeVisible()
  const stage = viewer.locator('#stage')
  const before = await stage.evaluate((el) => el.style.transform)
  await viewer.mouse.move(400, 300)
  await viewer.mouse.wheel(0, -400)
  await expect.poll(() => stage.evaluate((el) => el.style.transform)).not.toBe(before)
  await viewer.locator('[data-node]').filter({ hasText: 'Alpha' }).first().locator('text').first().click({ force: true })
  await expect(viewer.locator('#card')).toContainText('Secret note for alpha')
  expect(requests.filter((u) => !u.startsWith('about:') && !u.startsWith('data:'))).toEqual([])
})
