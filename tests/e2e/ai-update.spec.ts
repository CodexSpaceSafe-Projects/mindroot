import { expect, test, type Page } from '@playwright/test'
import { newMap, node } from './helpers'

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' }
const UPDATE = /AI：.*更新.*导图/

type Operation =
  | { type: 'create'; parentId: string; text: string; reason: string }
  | { type: 'update'; id: string; text: string; reason: string }
  | { type: 'update_note'; id: string; notes: string | null; reason: string }
  | { type: 'delete'; id: string; reason: string }

interface ModelRequest {
  messages: { role: string; content: string }[]
}

interface UpdatePayload {
  instruction: string
  scope: { kind: 'branch' | 'map'; rootId: string }
  nodes: { id: string; parentId: string | null; text: string }[]
}

async function stubModel(page: Page, reply: () => Operation[]) {
  const requests: ModelRequest[] = []
  await page.addInitScript(({ endpoint }) => {
    sessionStorage.setItem('mr.secret.mindroot.ai.apikey-bound', JSON.stringify({ endpoint, key: 'sk-e2e-update-key' }))
  }, { endpoint: ENDPOINT })
  await page.route(ENDPOINT, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    requests.push(request.postDataJSON() as ModelRequest)
    const content = JSON.stringify({ operations: reply() })
    await route.fulfill({ headers: CORS, json: { choices: [{ message: { content } }] } })
  })
  return requests
}

const toolbarAi = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'AI', exact: true })
const aiMenu = (page: Page) => page.getByRole('menu', { name: 'AI', exact: true })
const updateDialog = (page: Page) => page.getByRole('dialog', { name: 'AI 更新导图', exact: true })

async function nodeId(page: Page, text: string) {
  const id = await node(page, text).getAttribute('data-node-id')
  if (!id) throw new Error(`The fixture node “${text}” has no ID`)
  return id
}

function updatePayload(request: ModelRequest): UpdatePayload {
  const content = request.messages.find(({ role }) => role === 'user')?.content
  if (!content) throw new Error('The AI request has no user message')
  return JSON.parse(content) as UpdatePayload
}

test('editor AI actions are available from the toolbar, shortcut, and node context menu', async ({ page }) => {
  const requests = await stubModel(page, () => [])
  await newMap(page, '# 发布计划\n- 设计阶段\n- 验收阶段')
  await node(page, '设计阶段').click()

  await toolbarAi(page).click()
  const menu = aiMenu(page)
  await expect(menu).toContainText('设计阶段')
  for (const title of ['扩展此节点', '查找此节点下的缺漏', '将此分支总结到笔记', '改写此节点的文本']) {
    await expect(menu.getByRole('menuitem', { name: `AI：${title}`, exact: true })).toBeVisible()
  }
  await expect(menu.getByRole('menuitem', { name: UPDATE })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  await page.keyboard.press('Alt+Shift+U')
  await expect(menu).toContainText('设计阶段')
  const update = menu.getByRole('menuitem', { name: UPDATE })
  await expect(update).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'AI：扩展此节点' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(update).toBeFocused()
  await page.keyboard.press('Enter')
  const dialog = updateDialog(page)
  await expect(dialog).toContainText('设计阶段')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  // Right-click a different node without selecting it first.
  await node(page, '验收阶段').click({ button: 'right' })
  await page.getByRole('menu', { name: '节点菜单' }).getByRole('menuitem', { name: 'AI 助手' }).click()
  const contextAi = page.getByRole('menu', { name: '节点“验收阶段”的 AI 操作' })
  await contextAi.getByRole('menuitem', { name: '更新导图', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('验收阶段')
  await expect(dialog.getByRole('radio', { name: /当前分支/ })).toBeChecked()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(requests).toHaveLength(0)
})

test('the existing AI update dialog previews and applies edits to the checked node note', async ({ page }) => {
  let operations: Operation[] = []
  const requests = await stubModel(page, () => operations)
  await newMap(page, '# 项目\n- 发布\n  > 原定星期五上线\n  - 旧提醒\n    > 原提醒\n- 其他\n  > 分支外笔记')
  operations = [
    { type: 'update_note', id: await nodeId(page, '发布'), notes: '新版星期四上线', reason: '发布日期提前' },
    { type: 'update_note', id: await nodeId(page, '旧提醒'), notes: null, reason: '用户要求清空旧提醒' },
  ]
  await node(page, '发布').click()
  await toolbarAi(page).click()
  await aiMenu(page).getByRole('menuitem', { name: UPDATE }).click()
  const dialog = updateDialog(page)
  const include = dialog.getByRole('checkbox', { name: '包含节点笔记' })
  await expect(include).not.toBeChecked()
  await include.check()
  await dialog.getByRole('textbox', { name: '新内容' }).fill('更新发布笔记为星期四，并清空旧提醒的笔记。')
  await dialog.getByRole('button', { name: '分析变更', exact: true }).click()
  await expect(dialog.getByRole('checkbox', { name: '更新笔记：发布' })).toBeChecked()
  await expect(dialog.getByRole('checkbox', { name: '清空笔记：旧提醒' })).not.toBeChecked()
  await expect(dialog).toContainText('原定星期五上线')
  await expect(dialog).toContainText('新版星期四上线')
  expect(requests).toHaveLength(1)
  expect(requests[0].messages[1].content).toContain('原定星期五上线')
  expect(requests[0].messages[1].content).not.toContain('分支外笔记')
  await dialog.getByRole('button', { name: '应用选中的变更' }).click()
  await expect(dialog).toHaveCount(0)
  await node(page, '发布').getByRole('button', { name: '打开笔记' }).click()
  const card = page.getByRole('dialog', { name: '“发布”的笔记' })
  await expect(card).toContainText('新版星期四上线')
  await page.keyboard.press('Escape')
  await expect(node(page, '旧提醒').getByRole('button', { name: '打开笔记' })).toBeVisible()
})

test('AI analyzes only the current branch and applies the checked changes as one undo step', async ({ page }) => {
  let operations: Operation[] = []
  const requests = await stubModel(page, () => operations)
  await newMap(page, '# 项目总览\n- 发布阶段\n  - 周五上线\n    > 内部发布备忘\n  - 旧审批\n    - 旧表格\n- 内部预算保密')
  const branchId = await nodeId(page, '发布阶段')
  const scheduleId = await nodeId(page, '周五上线')
  const oldId = await nodeId(page, '旧审批')
  const oldChildId = await nodeId(page, '旧表格')
  operations = [
    { type: 'update', id: scheduleId, text: '周二上线', reason: '会议纪要确认提前上线' },
    { type: 'create', parentId: branchId, text: '长沙站点', reason: '确定新增长沙站点' },
    { type: 'create', parentId: branchId, text: '额外复盘', reason: '补充复盘安排' },
    { type: 'delete', id: oldId, reason: '旧审批已停止使用' },
  ]

  await node(page, '发布阶段').click()
  await toolbarAi(page).click()
  await aiMenu(page).getByRole('menuitem', { name: UPDATE }).click()
  const dialog = updateDialog(page)
  await expect(dialog.getByRole('radio', { name: /当前分支/ })).toBeChecked()
  const analysis = dialog.getByRole('button', { name: '分析变更', exact: true })
  await expect(analysis).toBeDisabled()
  const instruction = '按会议纪要将上线提前到周二，新增长沙站点，移除旧审批。'
  await dialog.getByRole('textbox', { name: '新内容' }).fill(instruction)
  expect(requests).toHaveLength(0)
  await analysis.click()

  const update = dialog.getByRole('checkbox', { name: '更新：周五上线', exact: true })
  const create = dialog.getByRole('checkbox', { name: '新增：长沙站点', exact: true })
  const extra = dialog.getByRole('checkbox', { name: '新增：额外复盘', exact: true })
  const remove = dialog.getByRole('checkbox', { name: '删除：旧审批', exact: true })
  await expect(update).toBeChecked()
  await expect(create).toBeChecked()
  await expect(remove).not.toBeChecked()
  await expect(dialog).toContainText('会议纪要确认提前上线')
  await expect(dialog).toContainText('周二上线')
  await expect(dialog).toContainText('将删除 2 个节点')

  expect(requests).toHaveLength(1)
  const payload = updatePayload(requests[0])
  expect(payload.instruction).toBe(instruction)
  expect(payload.scope).toEqual({ kind: 'branch', rootId: branchId })
  expect(payload.nodes.map(({ id }) => id).sort()).toEqual([branchId, scheduleId, oldId, oldChildId].sort())
  expect(payload.nodes).toContainEqual({ id: branchId, parentId: null, text: '发布阶段' })
  expect(JSON.stringify(requests[0])).not.toContain('项目总览')
  expect(JSON.stringify(requests[0])).not.toContain('内部发布备忘')
  expect(JSON.stringify(requests[0])).not.toContain('内部预算保密')
  await expect(node(page, '周五上线')).toHaveCount(1)
  await expect(node(page, '周二上线')).toHaveCount(0)

  await extra.uncheck()
  await dialog.getByRole('button', { name: '应用选中的变更', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(node(page, '周二上线')).toBeVisible()
  await expect(node(page, '长沙站点')).toBeVisible()
  await expect(node(page, '旧审批')).toBeVisible()
  await expect(node(page, '旧表格')).toBeVisible()
  await expect(node(page, '额外复盘')).toHaveCount(0)
  expect(requests).toHaveLength(1)

  const undo = page.getByRole('button', { name: '撤销', exact: true })
  await undo.click()
  await expect(node(page, '周五上线')).toBeVisible()
  await expect(node(page, '周二上线')).toHaveCount(0)
  await expect(node(page, '长沙站点')).toHaveCount(0)
  await expect(undo).toBeDisabled()
})

test('the whole-map scope sends both branches and only deletes a branch after explicit selection', async ({ page }) => {
  let operations: Operation[] = []
  const requests = await stubModel(page, () => operations)
  await newMap(page, '# 开店计划\n- 商品\n- 作废活动\n  - 旧促销')
  const rootId = await nodeId(page, '开店计划')
  const productId = await nodeId(page, '商品')
  const staleId = await nodeId(page, '作废活动')
  const promoId = await nodeId(page, '旧促销')
  operations = [{ type: 'delete', id: staleId, reason: '该活动已取消' }]

  await node(page, '商品').click()
  await toolbarAi(page).click()
  await aiMenu(page).getByRole('menuitem', { name: UPDATE }).click()
  const dialog = updateDialog(page)
  await dialog.getByRole('radio', { name: /整张导图/ }).check()
  await dialog.getByRole('textbox', { name: '新内容' }).fill('取消作废活动及其促销。')
  expect(requests).toHaveLength(0)
  await dialog.getByRole('button', { name: '分析变更', exact: true }).click()

  const remove = dialog.getByRole('checkbox', { name: '删除：作废活动', exact: true })
  const apply = dialog.getByRole('button', { name: '应用选中的变更', exact: true })
  await expect(remove).not.toBeChecked()
  await expect(apply).toBeDisabled()
  expect(requests).toHaveLength(1)
  const payload = updatePayload(requests[0])
  expect(payload.scope).toEqual({ kind: 'map', rootId })
  expect(payload.nodes.map(({ id }) => id).sort()).toEqual([rootId, productId, staleId, promoId].sort())
  await expect(node(page, '旧促销')).toHaveCount(1)

  await remove.check()
  await apply.click()
  await expect(dialog).toHaveCount(0)
  await expect(node(page, '商品')).toBeVisible()
  await expect(node(page, '作废活动')).toHaveCount(0)
  await expect(node(page, '旧促销')).toHaveCount(0)

  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(node(page, '作废活动')).toBeVisible()
  await expect(node(page, '旧促销')).toBeVisible()
})
