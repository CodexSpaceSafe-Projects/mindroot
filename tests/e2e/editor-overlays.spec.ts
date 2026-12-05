import { expect, test, type Locator } from '@playwright/test'
import { newMap, node } from './helpers'

async function expectAboveSidebar(option: Locator) {
  await expect(option).toBeVisible()
  await expect.poll(() => option.evaluate((item) => {
    const sidebar = document.querySelector('aside[aria-label="侧边栏"]')?.getBoundingClientRect()
    if (!sidebar) return false
    const rect = item.getBoundingClientRect()
    const left = Math.max(rect.left, sidebar.left)
    const right = Math.min(rect.right, sidebar.right)
    const top = Math.max(rect.top, sidebar.top)
    const bottom = Math.min(rect.bottom, sidebar.bottom)
    if (right <= left || bottom <= top) return false
    return item.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
  })).toBe(true)
}

test('the editor toolbar menus are clickable where they overlap the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await newMap(page, '# 项目\n- 发布\n- 验收')
  await node(page, '发布').click()
  const sidebar = page.getByRole('complementary', { name: '侧边栏' })
  if (!(await sidebar.isVisible())) await page.getByRole('button', { name: '切换侧边栏' }).click()
  await page.getByLabel('添加标签').fill('计划')
  await page.getByLabel('添加标签').press('Enter')

  const toolbar = page.getByRole('banner')
  const layout = toolbar.getByTitle('布局', { exact: true })
  await layout.click()
  const layoutOption = page.getByRole('menuitemradio', { name: '向右树状图', exact: true })
  await expectAboveSidebar(layoutOption)
  await layoutOption.click()

  const tags = toolbar.getByRole('button', { name: '按标签筛选' })
  await tags.click()
  const tagOption = page.getByRole('menuitemcheckbox', { name: /^#计划(?:$|\s)/ })
  await expectAboveSidebar(tagOption)
  await tagOption.click()
  await expect(tagOption).toBeChecked()
  await tags.click()

  await toolbar.getByRole('button', { name: 'AI', exact: true }).click()
  const aiOption = page.getByRole('menuitem', { name: 'AI：更新导图', exact: true })
  await expectAboveSidebar(aiOption)
  await aiOption.click()
  await expect(page.getByRole('dialog', { name: 'AI 更新导图' })).toBeVisible()
})

test('Command+K stays horizontally centered from the first animation frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await newMap(page)
  await page.addStyleTag({ content: '[role="dialog"].rise { animation-duration: 1200ms !important; }' })

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.keyboard.press('Meta+k')
    const dialog = page.getByRole('dialog', { name: '命令面板' })
    await expect(dialog).toBeVisible()
    const offsets = await dialog.evaluate((element) => {
      const animation = element.getAnimations()[0]
      animation?.pause()
      return [0, 100, 600, 1200].map((time) => {
        if (animation) animation.currentTime = time
        const { left, width } = element.getBoundingClientRect()
        return Math.abs(left + width / 2 - window.innerWidth / 2)
      })
    })
    for (const offset of offsets) expect(offset).toBeLessThan(1)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
})
