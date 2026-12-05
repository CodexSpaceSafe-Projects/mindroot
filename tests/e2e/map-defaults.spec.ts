import { expect, test, type Locator, type Page } from '@playwright/test'
import { newMap, node } from './helpers'

async function mapPanel(page: Page) {
  const sidebar = page.getByRole('complementary', { name: '侧边栏' })
  const toggle = page.getByRole('button', { name: '切换侧边栏' })
  if (await toggle.getAttribute('aria-pressed') !== 'true') await toggle.click()
  await mapButton(sidebar, '导图').click()
  return sidebar
}

function mapButton(panel: Locator, name: string) {
  return panel.getByRole('button', { name, exact: true })
}

const customStyle = {
  layout: '放射布局',
  edge: '折线',
  theme: '森林',
  font: 'serif',
  direction: '从右到左',
  background: '网格',
}

async function expectStyle(panel: Locator, style: typeof customStyle) {
  await expect(mapButton(panel, style.layout)).toHaveClass(/\bbg-active\b/)
  await expect(mapButton(panel, style.theme)).toHaveClass(/\bbg-active\b/)
  for (const name of [style.edge, style.direction, style.background]) {
    await expect(mapButton(panel, name)).toHaveClass(/\bon\b/)
  }
  await expect(panel.getByLabel('导图字体')).toHaveValue(style.font)
}

test('saved map defaults survive a reload, apply to new maps and can be reset', async ({ page }) => {
  const banner = page.getByRole('banner')
  const back = banner.getByRole('button', { name: '全部导图', exact: true })
  const create = banner.getByRole('button', { name: '新建导图', exact: true })
  const tree = page.getByRole('tree', { name: '思维导图' })

  await newMap(page, '# 样式来源\n- 来源分支')
  const source = await mapPanel(page)
  for (const name of [customStyle.layout, customStyle.edge, customStyle.theme, customStyle.direction, customStyle.background]) {
    await mapButton(source, name).click()
  }
  await source.getByLabel('导图字体').selectOption(customStyle.font)
  await mapButton(source, '编辑八种颜色').click()
  const paletteColor = (panel: Locator) => panel.getByRole('group', { name: '自定义调色板' }).getByLabel('颜色 1', { exact: true })
  await paletteColor(source).fill('#123456')
  await mapButton(source, '设为新导图默认配置').click()
  await expect(page.getByText('已保存新导图默认配置。', { exact: true })).toBeVisible()

  // A later change to the source map leaves the saved defaults intact.
  await source.getByLabel('导图字体').selectOption('mono')
  await back.click()
  await expect(create).toBeVisible()
  await page.reload()
  await create.click()
  await expect(tree.getByRole('treeitem')).toHaveCount(1)
  await expect(tree.getByRole('treeitem', { name: '中心主题' })).toBeVisible()
  const blank = await mapPanel(page)
  await expectStyle(blank, customStyle)
  await expect(paletteColor(blank)).toHaveValue('#123456')

  await back.click()
  await page.getByRole('region', { name: '新建导图选项' }).getByRole('button', { name: /^项目计划/ }).click()
  await expect(node(page, '里程碑')).toBeVisible()
  const template = await mapPanel(page)
  await expectStyle(template, customStyle)
  await expect(paletteColor(template)).toHaveValue('#123456')

  await back.click()
  await banner.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '设置' })
  await settings.getByRole('button', { name: '常规', exact: true }).click()
  const defaults = settings.getByRole('region', { name: '新导图默认配置' })
  await expect(defaults.getByText('已使用自定义配置')).toBeVisible()
  await mapButton(defaults, '恢复内置默认').click()
  await expect(defaults.getByText('当前使用内置配置')).toBeVisible()
  await settings.getByRole('button', { name: '关闭', exact: true }).click()
  await page.reload()

  await create.click()
  await expect(tree.getByRole('treeitem')).toHaveCount(1)
  await expect(tree.getByRole('treeitem', { name: '中心主题' })).toBeVisible()
  const reset = await mapPanel(page)
  await expectStyle(reset, { layout: '思维导图', edge: '曲线', theme: '薄荷', font: 'inter', direction: '从左到右', background: '圆点' })
  await expect(paletteColor(reset)).toHaveCount(0)

  await back.click()
  await page.getByRole('button', { name: '打开“样式来源”', exact: true }).click()
  await expect(node(page, '来源分支')).toBeVisible()
  const existing = await mapPanel(page)
  await expectStyle(existing, { ...customStyle, font: 'mono' })
  await expect(paletteColor(existing)).toHaveValue('#123456')
})
