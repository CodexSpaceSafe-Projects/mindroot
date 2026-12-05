import type { Plugin } from '../../types'
import { CloudController, getCloudController, setCloudController } from './controller'
import { CloudPanel } from './CloudPanel'
import { CloudStatus } from './CloudStatus'

/** Keeps your maps in step on every device through a Mindroot account (or a server your organisation runs). Works in the browser and in the app. */
export const cloudPlugin: Plugin = {
  manifest: {
    id: 'mindroot.cloud',
    name: '云同步',
    version: '1.0.0',
    description: '使用 Mindroot 账号在手机、平板和电脑间同步思维导图。离线编辑的更改会在重新联网后合并。',
    permissions: ['secrets'],
  },
  async activate(ctx) {
    const c = new CloudController(ctx)
    setCloudController(c)
    ctx.settingsPanel.register({ title: '云同步', render: () => <CloudPanel /> })
    ctx.status.register({ id: 'status', order: 11, render: () => <CloudStatus /> })
    await c.init()
  },
  deactivate() {
    getCloudController()?.dispose()
    setCloudController(null)
  },
}
