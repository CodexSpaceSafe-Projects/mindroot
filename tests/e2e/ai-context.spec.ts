import { expect, test } from '@playwright/test'
import { newMap, node } from './helpers'

test('AI context actions use the right-clicked node even when another node is primary', async ({ page }) => {
  let outbound = 0
  const prompts: string[] = []
  await page.addInitScript(() => {
    localStorage.setItem('mr.tour', 'done')
    sessionStorage.setItem('mr.secret.mindroot.ai.apikey', 'sk-e2e-test-key')
  })
  await page.route('https://openrouter.ai/**', async (route) => {
    outbound++
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    prompts.push(req.postDataJSON().messages[1].content)
    await route.fulfill({ headers, json: { choices: [{ message: { content: '{"items":["AI 子节点"]}' } }] } })
  })

  await newMap(page, '# 导图\n- 右键目标\n- 另一个分支')
  const target = node(page, '右键目标')
  const sibling = node(page, '另一个分支')
  await target.click()
  await sibling.click({ modifiers: ['Shift'] })
  await expect(target).toHaveAttribute('aria-selected', 'true')
  await expect(sibling).toHaveAttribute('aria-selected', 'true')

  await target.click({ button: 'right' })
  const menu = page.getByRole('menu', { name: '节点菜单' })
  const trigger = menu.getByRole('menuitem', { name: 'AI 助手' })
  const submenu = page.getByRole('menu', { name: '节点“右键目标”的 AI 操作' })
  const expand = submenu.getByRole('menuitem', { name: '扩展此节点' })
  await expect(menu.getByRole('menuitem', { name: /编辑文字/ })).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowUp')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(expand).toBeFocused()
  await expect(submenu.getByRole('menuitem', { name: '更新导图' })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(submenu).toHaveCount(0)
  await expect(trigger).toBeFocused()

  await trigger.click()
  await expect(expand).toBeFocused()
  expect(outbound).toBe(0)
  await page.keyboard.press('Enter')

  await expect(menu).toHaveCount(0)
  await expect(submenu).toHaveCount(0)
  await expect(node(page, 'AI 子节点')).toBeVisible()
  await expect(target).toHaveAttribute('aria-expanded', 'true')
  await expect(sibling).not.toHaveAttribute('aria-expanded')
  await expect(target).toHaveAttribute('aria-selected', 'true')
  await expect(sibling).toHaveAttribute('aria-selected', 'true')
  expect(prompts).toHaveLength(1)
  expect(prompts[0]).toContain('右键目标')
  expect(prompts[0]).not.toContain('另一个分支')

  const requestsAfterExpand = outbound
  await sibling.click({ button: 'right' })
  await trigger.click()
  await page.getByRole('menu', { name: '节点“另一个分支”的 AI 操作' }).getByRole('menuitem', { name: '更新导图' }).click()
  const update = page.getByRole('dialog', { name: 'AI 更新导图' })
  await expect(update.getByRole('radio', { name: '当前分支' })).toBeChecked()
  await expect(update).toContainText('「另一个分支」')
  expect(outbound).toBe(requestsAfterExpand)
})
