import type { Plugin } from '../../types'
import { CloudController, getCloudController, setCloudController } from './controller'
import { CloudPanel } from './CloudPanel'
import { CloudStatus } from './CloudStatus'

/** Keeps your maps in step on every device through a Mindroot account (or a server your organisation runs). Works in the browser and in the app. */
export const cloudPlugin: Plugin = {
  manifest: {
    id: 'mindroot.cloud',
    name: 'Cloud sync',
    version: '1.0.0',
    description: 'Keep your maps in step on your phone, tablet and computers through a Mindroot account. Edit offline: changes merge when you reconnect.',
    permissions: ['secrets'],
  },
  async activate(ctx) {
    const c = new CloudController(ctx)
    setCloudController(c)
    ctx.settingsPanel.register({ title: 'Cloud sync', render: () => <CloudPanel /> })
    ctx.status.register({ id: 'status', order: 11, render: () => <CloudStatus /> })
    await c.init()
  },
  deactivate() {
    getCloudController()?.dispose()
    setCloudController(null)
  },
}
