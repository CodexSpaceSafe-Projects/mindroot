import { expect, test } from '@playwright/test'
import { newMap, node } from './helpers'

test('node labels render inline Markdown while editing and saved data use the original syntax', async ({ page }) => {
  await newMap(page, '# Root\n- Draft')
  const raw = '**重要** *待办* ~~旧~~ `A < B`'
  const label = '重要 待办 旧 A < B'
  const field = page.getByRole('textbox', { name: '编辑节点文字' })
  const rendered = page.getByRole('treeitem', { name: label, exact: true })
  await node(page, 'Draft').dblclick()
  await field.fill(raw)
  await field.press('Escape')
  await expect(rendered.locator('strong')).toHaveText('重要')
  await expect(rendered.locator('em')).toHaveText('待办')
  await expect(rendered.locator('del')).toHaveText('旧')
  await expect(rendered.locator('code')).toHaveText('A < B')
  await expect(page.getByText('已保存', { exact: true })).toBeVisible()
  await page.reload()
  await expect(rendered.locator('strong')).toHaveText('重要')
  await rendered.dblclick()
  await expect(field).toHaveValue(raw)
  await field.press('Escape')
  await expect(page.getByRole('treeitem')).toHaveCount(2)
})
