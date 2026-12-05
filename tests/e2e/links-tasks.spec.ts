import { expect, test, type Page } from '@playwright/test'
import { newMap, node, shoot } from './helpers'

async function openPanel(page: Page) {
  const b = page.getByRole('button', { name: '切换侧边栏' })
  if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click()
}
test('link a node to another map, follow it, see the backlink, come back', async ({ page }) => {
  await newMap(page, '# Target map\n- T1\n- T2')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '全部导图' }).click()
  await newMap(page, '# Source map\n- S1')
  await node(page, 'S1').click()
  await openPanel(page)
  await page.getByLabel('链接的导图').selectOption({ label: 'Target map' })
  await page.getByRole('button', { name: '选择节点' }).click()
  await page.getByRole('button', { name: '打开', exact: true }).waitFor({ state: 'visible' })
  await page.getByLabel('在链接的导图中查找节点').fill('T2')
  await page.getByRole('option', { name: 'T2' }).click()
  await expect(page.locator('[data-badge="maplink"]')).toBeVisible()
  await page.waitForTimeout(900)

  await page.locator('[data-badge="maplink"]').click()
  await expect(node(page, 'T2')).toBeVisible()
  await expect(page.getByLabel('导图标题')).toHaveValue('Target map')
  // the selected node is T2 (the link target) and shows the backlink
  await node(page, 'T2').click()
  await openPanel(page)
  await expect(page.getByRole('list', { name: '反向链接' }).first()).toContainText('S1')
  await shoot(page, 'maplink')
  await page.getByRole('list', { name: '反向链接' }).first().getByRole('button').click()
  await expect(page.getByLabel('导图标题')).toHaveValue('Source map')
  await expect(page.locator('[data-node-id].selected')).toContainText('S1')
})

test('tasks view: tasks from two maps grouped by date, tick one, reopen the map and it is done', async ({ page }) => {
  const day = (offset: number) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }
  await newMap(page, '# Alpha map\n- Write report\n- Plain idea')
  await node(page, 'Write report').click()
  await openPanel(page)
  await page.getByLabel('设为任务').check()
  await page.getByLabel('截止日期').fill(day(-2))
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '全部导图' }).click()
  await newMap(page, '# Beta map\n- Call Sam')
  await node(page, 'Call Sam').click()
  await openPanel(page)
  await page.getByLabel('设为任务').check()
  await page.getByLabel('截止日期').fill(day(0))
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: '全部导图' }).click()

  await page.getByRole('button', { name: '任务' }).click()
  await expect(page.locator('[data-bucket="overdue"] [data-task]')).toContainText('Write report')
  await expect(page.locator('[data-bucket="today"] [data-task]')).toContainText('Call Sam')
  await expect(page.locator('[data-bucket="today"] time')).toHaveAttribute('datetime', day(0))
  await expect(page.locator('[data-bucket="today"] time')).toContainText(/\d{4}年\d{1,2}月\d{1,2}日/)
  await expect(page.getByText('Plain idea')).toHaveCount(0)
  await shoot(page, 'tasks')

  await page.getByRole('button', { name: '将“Write report”标为已完成' }).click()
  await expect(page.locator('[data-bucket="done"] [data-task]')).toContainText('Write report')
  await expect(page.locator('[data-bucket="overdue"]')).toHaveCount(0)

  // open the map from the task: the change is saved
  await page.locator('[data-bucket="done"] [data-task]').getByRole('button').nth(1).click()
  await node(page, 'Write report').click()
  await openPanel(page)
  await expect(page.getByLabel('已完成', { exact: true })).toBeChecked()
})
