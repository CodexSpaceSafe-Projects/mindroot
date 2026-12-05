import { expect, test } from '@playwright/test'
import { openApp, shoot } from './helpers'

// The other tests run with the tour off (playwright.config.ts). Here the user is new.
test.use({ storageState: { cookies: [], origins: [] } })

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

async function blankMap(page: import('@playwright/test').Page) {
  await openApp(page)
  await page.getByRole('banner').getByRole('button', { name: '新建导图' }).click()
  await expect(page.locator('[data-node-id]').first()).toBeVisible()
}

test('the first map shows a tour that follows what the user does', async ({ page }) => {
  await blankMap(page)
  const tour = page.getByRole('status', { name: '快速入门' })
  await expect(tour).toContainText('按 Tab 添加第一个想法')
  await shoot(page, 'tour-first')

  await page.keyboard.press('Tab')
  await expect(tour).toContainText('按 Enter 添加下一个想法')
  await page.keyboard.type('One')
  await page.keyboard.press('Enter')
  await expect(tour).toContainText('K 查看所有命令')
  await expect(tour).not.toContainText('ai there')
  await page.keyboard.type('Two')
  await page.keyboard.press('Escape')

  await page.keyboard.press(`${mod}+k`)
  await expect(page.getByRole('dialog', { name: '命令面板' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tour).toContainText('查看快捷键列表')
  await expect(tour).toContainText('搜索快捷键')
  await shoot(page, 'tour-last')

  await tour.getByRole('button', { name: '快捷键' }).click()
  await expect(page.getByRole('dialog', { name: '键盘快捷键' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()

  // not shown on the next map, and not after a reload
  await page.reload()
  await expect(page.locator('[data-node-id]').first()).toBeVisible()
  await expect(tour).toBeHidden()
})

test('the tour can be skipped and started again from the palette', async ({ page }) => {
  await blankMap(page)
  const tour = page.getByRole('status', { name: '快速入门' })
  await tour.getByRole('button', { name: '跳过引导' }).click()
  await expect(tour).toBeHidden()
  await page.reload()
  await expect(page.locator('[data-node-id]').first()).toBeVisible()
  await expect(tour).toBeHidden()

  await page.keyboard.press(`${mod}+k`)
  await page.keyboard.insertText('快速入门')
  await page.keyboard.press('Enter')
  await expect(tour).toContainText('按 Tab')
})

test('a phone gets the tour with buttons, not keys', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await blankMap(page)
  const tour = page.getByRole('status', { name: '快速入门' })
  await expect(tour).toContainText('点击下方的子节点')
  await page.getByRole('button', { name: /子节点/ }).click()
  await expect(tour).toContainText('点击同级节点')
  await page.getByRole('button', { name: /同级节点/ }).click()
  await expect(tour).toContainText('选中一个想法即可更改颜色')
  await expect(tour.getByRole('button', { name: '快捷键' })).toHaveCount(0)
  await tour.getByRole('button', { name: '知道了' }).click()
  await expect(tour).toBeHidden()
})

for (const q of ['?', 'help', 'shortcut', '快捷键']) {
  test(`the palette finds the shortcut list with "${q}"`, async ({ page }) => {
    await blankMap(page)
    await page.keyboard.press(`${mod}+k`)
    const palette = page.getByRole('dialog', { name: '命令面板' })
    await page.keyboard.insertText(q)
    await expect(palette.getByRole('button').first()).toContainText('键盘快捷键')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: '键盘快捷键' })).toBeVisible()
  })
}
