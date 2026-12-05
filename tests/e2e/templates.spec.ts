import { expect, test } from '@playwright/test'
import { newMap, node, shoot } from './helpers'

test('save a map as a template, start a new map from it, delete the template', async ({ page }) => {
  await newMap(page, '# 每周计划\n- 周一\n  - 早会\n- 周五')
  await page.keyboard.press('Control+k')
  await page.getByPlaceholder(/输入命令/).fill('将此导图另存为模板')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/已保存为模板/)).toBeVisible()
  await page.getByRole('button', { name: '全部导图' }).click()
  const card = page.locator('[data-user-template]')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('每周计划')
  await shoot(page, 'templates')

  await card.getByRole('button', { name: /从模板.*新建导图/ }).click()
  await expect(node(page, '早会')).toBeVisible()
  await expect(node(page, '周五')).toBeVisible()
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '全部导图' }).click()
  await expect(page.getByRole('button', { name: /打开“每周计划”/ })).toHaveCount(2) // the original and the new map

  await card.hover()
  await card.getByRole('button', { name: /删除模板/ }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.locator('[data-user-template]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /打开“每周计划”/ })).toHaveCount(2) // maps stay
})
