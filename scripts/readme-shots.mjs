#!/usr/bin/env node
// Makes the screenshots that README.md shows. It drives the web build (the same UI as the desktop app).
//
//   node scripts/readme-shots.mjs              write docs/screenshots/*.png
//   node scripts/readme-shots.mjs --out <dir>  write to another folder
//   node scripts/readme-shots.mjs --url <url>  use a dev server that already runs (default http://localhost:1420)
//
// If nothing answers on the URL, the script starts `pnpm dev` and stops it at the end.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：node scripts/readme-shots.mjs [--out docs/screenshots] [--url http://localhost:1420]')
  process.exit(0)
}
const OUT = resolve(flag('--out', 'docs/screenshots'))
const URL_ = flag('--url', 'http://localhost:1420')

// ---------- demo maps ----------

let seq = 0
/** Turn a nested `{ text, ...fields, kids: [] }` tree into the flat `nodes` record of a map file. */
function flatten(tree, nodes = {}, parentId = null) {
  const id = tree.id ?? `n${++seq}`
  const { kids = [], id: _id, ...fields } = tree
  nodes[id] = { id, parentId, children: [], ...fields }
  for (const k of kids) nodes[id].children.push(flatten(k, nodes, id).id)
  return { id, nodes }
}

function makeMap(title, tree, extra = {}) {
  const { id, nodes } = flatten(tree)
  return JSON.stringify({ v: 1, meta: { title, tags: extra.tags ?? [] }, root: id, nodes, relations: [], layout: 'mindmap', edge: 'curve', themeId: 'mint', bg: 'dots', ...extra })
}

const NOTES = `## 访谈计划

采访 **8 位** 每年规划两次以上旅行的用户。

- 上次用什么工具规划旅行？
- 哪个环节最耗时？
- 愿意为哪些功能付费？

\`\`\`text
每人 30 分钟，录音前征得同意
\`\`\`
`

// All content below is invented demo data.
const heroMap = makeMap(
  '产品发布计划',
  {
    id: 'root', text: '产品发布计划', icon: 'lucide:rocket',
    kids: [
      {
        text: '调研', icon: 'lucide:search', side: 'right',
        kids: [
          { id: 'local', text: '用户访谈', icon: 'lucide:users', notes: NOTES, notesFmt: 'md', tags: ['调研'] },
          { text: '竞品分析', icon: 'lucide:chart', tags: ['调研'] },
          { id: 'insights', text: '主要发现', icon: 'lucide:lightbulb' },
        ],
      },
      {
        text: '设计', icon: 'lucide:edit', side: 'right',
        kids: [
          { id: 'wire', text: '线框图', icon: 'lucide:image' },
          { text: '可用性测试', icon: 'lucide:target' },
          { text: '品牌与配色', icon: 'emoji:🎨' },
        ],
      },
      {
        text: '发布清单', icon: 'lucide:flag', side: 'right',
        kids: [
          { id: 't1', text: '落地页', done: true, tags: ['发布'] },
          { id: 't2', text: '演示视频', done: true, tags: ['发布'] },
          { id: 't3', text: '媒体资料', done: false, due: '2027-03-12', tags: ['发布'] },
          { text: '发布公告', done: false, due: '2027-03-15', tags: ['发布'] },
        ],
      },
      {
        text: '开发', icon: 'lucide:code', side: 'left',
        kids: [
          { text: '原型', icon: 'lucide:zap' },
          { text: '邀请 50 位用户测试', icon: 'emoji:🧪' },
          { text: '修复 10 个主要问题', icon: 'emoji:🐛' },
        ],
      },
      {
        text: '营销', icon: 'lucide:bell', side: 'left',
        kids: [
          { text: '订阅通讯' },
          { text: '发布文章' },
          { text: '社区活动' },
          { text: '联系合作伙伴', icon: 'lucide:mail' },
        ],
      },
      {
        text: '团队', icon: 'lucide:heart', side: 'left',
        kids: [
          { text: '每周沟通 30 分钟' },
          { text: '共享路线图' },
          { text: '预算', icon: 'lucide:money' },
        ],
      },
    ],
  },
  {
    tags: ['发布', '规划'],
    relations: [{ id: 'r1', from: 'insights', to: 'wire', label: '依据', arrow: 'end', dash: 'dashed' }],
    groups: [{ id: 'g1', ids: ['t1', 't2', 't3'] }],
  },
)

const travelMap = makeMap(
  '日本旅行',
  {
    text: '日本旅行', icon: 'lucide:pin',
    kids: [
      { text: '东京', kids: [{ text: '博物馆' }, { text: '美食之旅' }] },
      { text: '京都', kids: [{ text: '寺庙' }, { text: '茶馆' }] },
      { text: '出发前准备', kids: [{ text: '铁路通票', done: true }, { text: '预订酒店', done: false }] },
      { text: '预算', kids: [{ text: '机票' }, { text: '每天开销' }] },
    ],
  },
  { themeId: 'grape', tags: ['旅行'] },
)

const rtlMap = makeMap(
  'نقشه راه محصول',
  {
    text: 'نقشه راه محصول', icon: 'lucide:rocket',
    kids: [
      { text: 'پژوهش', icon: 'lucide:search', kids: [{ text: 'گفت‌وگو با کاربران' }, { text: 'بررسی رقبا' }] },
      { text: 'طراحی', icon: 'lucide:edit', kids: [{ text: 'طرح اولیه' }, { text: 'آزمون کاربردپذیری' }] },
      { text: 'ساخت', icon: 'lucide:code', kids: [{ text: 'نسخه آزمایشی', done: true }, { text: 'انتشار عمومی', done: false }] },
      { text: 'رشد', icon: 'lucide:chart', kids: [{ text: 'بازخورد' }, { text: 'جامعه کاربران' }] },
    ],
  },
  { dir: 'rtl', font: 'vazirmatn', themeId: 'grape', tags: ['فارسی'] },
)

const arabicMap = makeMap(
  'خطة المشروع',
  {
    text: 'خطة المشروع', icon: 'lucide:target',
    kids: [
      { text: 'البحث', icon: 'lucide:search', kids: [{ text: 'مقابلات المستخدمين' }, { text: 'تحليل المنافسين' }] },
      { text: 'التصميم', icon: 'lucide:edit', kids: [{ text: 'النماذج الأولية' }, { text: 'اختبار سهولة الاستخدام' }] },
      { text: 'التطوير', icon: 'lucide:code', kids: [{ text: 'النسخة التجريبية', done: true }, { text: 'إصلاح الأخطاء', done: false }] },
      { text: 'الإطلاق', icon: 'lucide:rocket', kids: [{ text: 'الصفحة التعريفية' }, { text: 'الإعلان' }] },
    ],
  },
  { dir: 'rtl', font: 'vazirmatn', layout: 'right', themeId: 'sunset', tags: ['عربي'] },
)

const orgMap = makeMap(
  '团队结构',
  {
    text: '产品团队', icon: 'lucide:users',
    kids: [
      { text: '设计', kids: [{ text: '调研' }, { text: '界面设计' }] },
      { text: '工程', kids: [{ text: '桌面版' }, { text: '同步' }, { text: '插件' }] },
      { text: '增长', kids: [{ text: '文档' }, { text: '社区' }] },
    ],
  },
  { layout: 'down', edge: 'elbow', themeId: 'ocean', tags: ['团队'] },
)

const radialMap = makeMap(
  '读书笔记：《深度工作》',
  {
    text: '深度工作', icon: 'lucide:book',
    kids: [
      { text: '专注工作', kids: [{ text: '建立习惯' }, { text: '投入资源' }] },
      { text: '适应无聊', kids: [{ text: '安排上网时段' }] },
      { text: '减少浮浅工作', kids: [{ text: '固定日程' }, { text: '学会拒绝' }] },
      { text: '衡量进度', kids: [{ text: '每天专注时长' }] },
      { text: '休息', kids: [{ text: '下班前收尾' }] },
    ],
  },
  { layout: 'radial', themeId: 'sunset', tags: ['阅读'] },
)

const weekMap = makeMap(
  '每周回顾',
  {
    text: '每周回顾', icon: 'lucide:calendar',
    kids: [
      { text: '本周成果', kids: [{ text: '完成初稿' }, { text: '跑步三次' }] },
      { text: '遇到的阻碍', kids: [{ text: '等待反馈' }] },
      { text: '下一步', kids: [{ text: '规划工作坊', done: false }, { text: '读完两章', done: false }] },
    ],
  },
  { layout: 'right', themeId: 'forest', tags: ['回顾'] },
)

// ---------- browser steps ----------

async function reachable(url) {
  try {
    return (await fetch(url)).ok
  } catch {
    return false
  }
}

async function ensureServer() {
  if (await reachable(URL_)) return null
  console.log('正在启动 pnpm dev…')
  const child = spawn('pnpm', ['dev'], { stdio: 'ignore', detached: true })
  for (let i = 0; i < 120; i++) {
    if (await reachable(URL_)) return child
    await new Promise((r) => setTimeout(r, 500))
  }
  process.kill(-child.pid)
  throw new Error(`等待 60 秒后，${URL_} 仍无响应`)
}

const banner = (page) => page.getByRole('banner')

async function importMap(page, name, json) {
  await page.goto(URL_)
  await banner(page).getByRole('button', { name: '新建导图' }).waitFor()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(json) })
  await page.locator('[data-node-id]').first().waitFor()
  await page.waitForTimeout(900) // autosave (600 ms) and the dashboard thumbnail
  await page.getByText('已导入', { exact: true }).waitFor({ state: 'hidden', timeout: 10_000 })
}

/** Open or close the side panel (the state is remembered between maps). */
async function sidePanel(page, open) {
  const btn = page.getByRole('button', { name: '切换侧边栏' })
  if (((await btn.getAttribute('aria-pressed')) === 'true') !== open) await btn.click()
  await page.waitForTimeout(350)
}

async function shot(page, name, scheme) {
  await page.emulateMedia({ colorScheme: scheme })
  await page.mouse.move(2, 450)
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log(`  ${name}.png`)
}

const fit = async (page) => {
  await page.getByRole('button', { name: '适应屏幕' }).click()
  await page.waitForTimeout(500)
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const server = await ensureServer()
  const browser = await chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
    // The web-only storage notice is not part of the product pictures.
    await ctx.addInitScript(() => { localStorage.setItem('mr.web.notice', 'off'); localStorage.setItem('mr.tour', 'done') })
    const page = await ctx.newPage()

    // supporting maps first, so the dashboard has content
    await importMap(page, 'week.json', weekMap)
    await importMap(page, 'travel.json', travelMap)
    await importMap(page, 'book.json', radialMap)

    await importMap(page, 'rtl.json', rtlMap)
    await sidePanel(page, false)
    await fit(page)
    await shot(page, 'rtl-dark', 'dark')

    await importMap(page, 'arabic.json', arabicMap)
    await sidePanel(page, false)
    await fit(page)
    await shot(page, 'arabic-light', 'light')

    await importMap(page, 'team.json', orgMap)
    await sidePanel(page, false)
    await fit(page)
    await shot(page, 'layout-dark', 'dark')

    await importMap(page, 'hero.json', heroMap)
    await sidePanel(page, false)
    await fit(page)
    await shot(page, 'map-dark', 'dark')
    await shot(page, 'map-light', 'light')

    // notes: select a node with Markdown notes; the side panel shows them
    await page.locator('[data-node-id="local"]').click() // before the panel opens: the panel covers this node
    await sidePanel(page, true)
    await page.getByRole('button', { name: '预览', exact: true }).or(page.getByRole('tab', { name: '预览', exact: true })).first().click()
    await page.getByText('访谈计划').last().scrollIntoViewIfNeeded()
    await page.getByText('录音前征得同意').last().scrollIntoViewIfNeeded()
    await shot(page, 'notes-light', 'light')
    await page.keyboard.press('Escape')
    await sidePanel(page, false)

    // outline beside the map
    await page.getByRole('button', { name: '切换大纲' }).click()
    await fit(page)
    await shot(page, 'outline-dark', 'dark')
    await page.getByRole('button', { name: '切换大纲' }).click()

    // presentation
    await page.locator('[data-node-id="root"]').click()
    await page.keyboard.press('F5')
    await page.waitForTimeout(600)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(700)
    await shot(page, 'present-dark', 'dark')
    await page.keyboard.press('Escape')

    // dashboard
    await page.getByRole('button', { name: '全部导图' }).click()
    await banner(page).getByRole('button', { name: '新建导图' }).waitFor()
    await page.waitForTimeout(600)
    await shot(page, 'dashboard-dark', 'dark')
    await shot(page, 'dashboard-light', 'light')
  } finally {
    await browser.close()
    if (server) process.kill(-server.pid)
  }
  console.log(`截图已保存到 ${OUT}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
