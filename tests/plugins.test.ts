import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emit, emitAndWait, setPluginEnabled, startPlugins, useRegistry } from '../src/plugins/host'
import type { Plugin, PluginContext } from '../src/plugins/types'
import { buildCommands } from '../src/ui/commands'

const manifest = (id: string) => ({ id, name: id.toUpperCase(), version: '1.0.0' })

function plugin(id: string, activate: (ctx: PluginContext) => void | Promise<void>, deactivate?: () => void): Plugin {
  return { manifest: manifest(id), activate, deactivate }
}

beforeEach(() => {
  localStorage.clear()
  useRegistry.setState({ plugins: [], commands: [], status: [], panels: [], newMap: [], ready: false })
})

describe('built-in feature host', () => {
  it('activates features and collects their commands, status chips and panels', async () => {
    const run = vi.fn()
    await startPlugins([
      plugin('t.one', (ctx) => {
        ctx.commands.register({ id: 'hello', title: 'Say hello', run })
        ctx.status.register({ id: 's', order: 5, render: () => null })
        ctx.settingsPanel.register({ title: 'One', render: () => null })
      }),
    ])
    const r = useRegistry.getState()
    expect(r.ready).toBe(true)
    expect(r.plugins[0]).toMatchObject({ state: 'active' })
    expect(r.commands.map((c) => c.id)).toEqual(['t.one:hello'])
    expect(r.status.map((s) => s.id)).toEqual(['t.one:s'])
    expect(r.panels.map((p) => p.pluginId)).toEqual(['t.one'])
    // plugin commands show up in the palette, under the plugin's name
    const cmd = buildCommands().find((c) => c.id === 't.one:hello')!
    expect(cmd.group).toBe('T.ONE')
    cmd.run()
    expect(run).toHaveBeenCalled()
  })

  it('turning a plugin off removes everything it added and calls deactivate', async () => {
    const off = vi.fn()
    const handler = vi.fn()
    await startPlugins([
      plugin('t.two', (ctx) => {
        ctx.commands.register({ id: 'c', title: 'C', run() {} })
        ctx.events.on('doc:saved', handler)
      }, off),
    ])
    emit('doc:saved', { id: 'a' })
    expect(handler).toHaveBeenCalledTimes(1)

    await setPluginEnabled('t.two', false)
    expect(off).toHaveBeenCalled()
    const r = useRegistry.getState()
    expect(r.plugins[0].state).toBe('disabled')
    expect(r.commands).toHaveLength(0)
    emit('doc:saved', { id: 'b' })
    expect(handler).toHaveBeenCalledTimes(1) // listener is gone

    await setPluginEnabled('t.two', true)
    expect(useRegistry.getState().commands).toHaveLength(1)
    expect(useRegistry.getState().plugins[0].state).toBe('active')
  })

  it('the on/off choice is remembered for the next start', async () => {
    const mk = () => [plugin('t.three', (ctx) => void ctx.commands.register({ id: 'c', title: 'C', run() {} }))]
    await startPlugins(mk())
    await setPluginEnabled('t.three', false)
    useRegistry.setState({ plugins: [], commands: [], status: [], panels: [] })
    await startPlugins(mk())
    expect(useRegistry.getState().plugins[0].state).toBe('disabled')
    expect(useRegistry.getState().commands).toHaveLength(0)
  })

  it('honors only registered feature settings from an older installation', async () => {
    const coreKey = 'mr.plugin.mindroot.core'
    localStorage.setItem(coreKey, JSON.stringify({ disabled: ['t.retained', 'mindroot.sync'], enabledExternal: ['t.old-plugin'] }))
    const activate = vi.fn()
    await startPlugins([plugin('t.retained', activate)])
    expect(useRegistry.getState().plugins.map((p) => [p.manifest.id, p.state])).toEqual([['t.retained', 'disabled']])
    expect(activate).not.toHaveBeenCalled()

    await setPluginEnabled('t.old-plugin', true)
    expect(activate).not.toHaveBeenCalled()
    await setPluginEnabled('t.retained', true)
    expect(activate).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem(coreKey)!)).toEqual({ disabled: [] })
  })

  it('a plugin that throws while starting is marked as failed and leaves nothing behind', async () => {
    await startPlugins([
      plugin('t.bad', (ctx) => {
        ctx.commands.register({ id: 'c', title: 'C', run() {} })
        throw new Error('boom')
      }),
      plugin('t.good', (ctx) => void ctx.commands.register({ id: 'ok', title: 'OK', run() {} })),
    ])
    const r = useRegistry.getState()
    expect(r.plugins.map((p) => [p.manifest.id, p.state])).toEqual([['t.bad', 'error'], ['t.good', 'active']])
    expect(r.plugins[0].error).toBe('boom')
    expect(r.commands.map((c) => c.id)).toEqual(['t.good:ok']) // the bad plugin's command was cleaned up
  })

  it('one failing event handler does not stop the others', async () => {
    const ok = vi.fn()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await startPlugins([
      plugin('t.e1', (ctx) => void ctx.events.on('doc:opened', () => { throw new Error('x') })),
      plugin('t.e2', (ctx) => void ctx.events.on('doc:opened', ok)),
    ])
    emit('doc:opened', { id: '1' })
    await Promise.resolve()
    expect(ok).toHaveBeenCalledWith({ id: '1' })
    spy.mockRestore()
  })

  it('emitAndWait waits for async handlers but gives up after the timeout', async () => {
    let finished = false
    await startPlugins([
      plugin('t.q', (ctx) => void ctx.events.on('app:before-quit', async () => { await new Promise((r) => setTimeout(r, 30)); finished = true })),
    ])
    await emitAndWait('app:before-quit', undefined, 1000)
    expect(finished).toBe(true)

    finished = false
    const t0 = Date.now()
    await emitAndWait('app:before-quit', undefined, 5) // handler needs 30 ms: we stop waiting
    expect(Date.now() - t0).toBeLessThan(25)
  })

  it('stores plugin settings with defaults', async () => {
    let ctx!: PluginContext
    await startPlugins([plugin('t.s', (c) => void (ctx = c))])
    expect(await ctx.settings.get({ a: 1, b: 'x' })).toEqual({ a: 1, b: 'x' })
    await ctx.settings.set({ a: 2 })
    expect(await ctx.settings.get({ a: 1, b: 'x' })).toEqual({ a: 2, b: 'x' })
  })
})

describe('built-in map access, networking and secrets', () => {
  const start = async (id: string) => {
    let ctx!: PluginContext
    await startPlugins([plugin(id, (c) => void (ctx = c))])
    return ctx
  }

  it('docs.edit makes one undo step', async () => {
    const { openDoc, undo, useDoc } = await import('../src/state/doc')
    const { createDoc } = await import('../src/core/tree')
    openDoc(createDoc('Root'))
    const ctx = await start('t.edit')
    const before = useDoc.getState().past.length
    const ok = ctx.docs.edit('Add two', (d) => {
      d.nodes[d.root].text = 'Changed'
      d.nodes[d.root].notes = 'n'
    })
    expect(ok).toBe(true)
    expect(useDoc.getState().past.length).toBe(before + 1)
    undo()
    expect(useDoc.getState().doc!.nodes[useDoc.getState().doc!.root].text).toBe('Root')
  })

  it('docs.edit returns false when no map is open and when nothing changed', async () => {
    const { closeDoc, openDoc } = await import('../src/state/doc')
    const { createDoc } = await import('../src/core/tree')
    closeDoc()
    const ctx = await start('t.edit2')
    expect(ctx.docs.edit('x', (d) => void (d.layout = 'right'))).toBe(false)
    openDoc(createDoc('Root'))
    expect(ctx.docs.edit('noop', () => {})).toBe(false)
  })

  it('docs.selection returns the selected ids', async () => {
    const { openDoc, select } = await import('../src/state/doc')
    const { createDoc } = await import('../src/core/tree')
    const d = createDoc('Root')
    openDoc(d)
    select([d.root])
    const ctx = await start('t.sel')
    expect(ctx.docs.selection()).toEqual([d.root])
  })

  it('net.request uses fetch in the browser and returns status and body', async () => {
    const f = vi.fn(async () => new Response('{"ok":true}', { status: 201 }))
    vi.stubGlobal('fetch', f)
    const ctx = await start('t.net')
    const res = await ctx.net!.request({ url: 'https://example.test/x', method: 'POST', headers: { a: 'b' }, body: '{}' })
    expect(res).toEqual({ status: 201, body: '{"ok":true}' })
    expect(f).toHaveBeenCalledWith('https://example.test/x', expect.objectContaining({ method: 'POST', body: '{}' }))
    vi.unstubAllGlobals()
  })

  it('net.request refuses plain http to a non-local host', async () => {
    const ctx = await start('t.net2')
    await expect(ctx.net!.request({ url: 'http://example.test/x', method: 'GET' })).rejects.toThrow(/https/)
  })

  it('secrets keep values per plugin and can be removed', async () => {
    const a = await start('t.sec1')
    await a.secrets!.set('key', 'S1')
    expect(await a.secrets!.get('key')).toBe('S1')
    const b = await start('t.sec2')
    expect(await b.secrets!.get('key')).toBeNull()
    await a.secrets!.remove('key')
    expect(await a.secrets!.get('key')).toBeNull()
  })
})
