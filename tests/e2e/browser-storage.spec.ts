import { expect, test } from '@playwright/test'

type StorageModules = {
  base: typeof import('../../src/sync/baseStore')
  cloud: typeof import('../../src/sync/cloudLocal')
  outline: typeof import('../../src/core/outline')
  storage: typeof import('../../src/io/storage')
}

declare global {
  interface Window {
    storageTest: StorageModules
  }
}

// A real 1px PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

test.beforeEach(async ({ page }) => {
  // Use a fresh browser context and the Vite origin without letting the app open the database first.
  await page.route('**/__storage-test__', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="en"><title>Storage tests</title></html>',
  }))
  await page.goto('/__storage-test__')
  await page.evaluate(async (paths) => {
    const [base, cloud, outline, storage] = await Promise.all([
      import(paths.base),
      import(paths.cloud),
      import(paths.outline),
      import(paths.storage),
    ])
    window.storageTest = { base, cloud, outline, storage }
  }, {
    base: '/src/sync/baseStore.ts',
    cloud: '/src/sync/cloudLocal.ts',
    outline: '/src/core/outline.ts',
    storage: '/src/io/storage.ts',
  })
})

test.describe('IndexedDB sync base', () => {
  test('sets, updates, and deletes a map base', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const s = window.storageTest.base.idbBaseStore()
      const before = await s.get('m1')
      await s.set('m1', { text: 'سلام\n', rev: 3 })
      const original = await s.get('m1')
      await s.set('m1', { text: 'newer', rev: 4 })
      const updated = await s.get('m1')
      await s.delete('m1')
      return { before, original, updated, after: await s.get('m1') }
    })
    expect(result).toEqual({
      before: null,
      original: { text: 'سلام\n', rev: 3 },
      updated: { text: 'newer', rev: 4 },
      after: null,
    })
  })

  test('starts at cursor zero and persists a new cursor', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const s = window.storageTest.base.idbBaseStore()
      const before = await s.cursor()
      await s.setCursor(42)
      return { before, after: await s.cursor() }
    })
    expect(result).toEqual({ before: 0, after: 42 })
  })

  test('lists map bases without the cursor', async ({ page }) => {
    const ids = await page.evaluate(async () => {
      const s = window.storageTest.base.idbBaseStore()
      await s.setCursor(5)
      await s.set('b', { text: '', rev: 2 })
      await s.set('a', { text: 'x', rev: 1 })
      return (await s.ids()).sort()
    })
    expect(ids).toEqual(['a', 'b'])
  })

  test('clears all map bases and the cursor', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const { idbBaseStore, clearSyncBase } = window.storageTest.base
      const s = idbBaseStore()
      await s.set('a', { text: 'x', rev: 1 })
      await s.setCursor(9)
      await clearSyncBase()
      return { ids: await s.ids(), cursor: await s.cursor() }
    })
    expect(result).toEqual({ ids: [], cursor: 0 })
  })

  test('upgrades a version 3 database without losing its maps', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const { outline, storage, base } = window.storageTest
      const doc = JSON.parse(JSON.stringify(outline.docFromOutline(outline.parseOutline('# Old map\n- Idea'))))
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('mindroot', 3)
        request.onupgradeneeded = () => {
          for (const name of ['maps', 'assets', 'templates']) request.result.createObjectStore(name)
        }
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('maps', 'readwrite')
          tx.objectStore('maps').put(doc, doc.meta.id)
          tx.oncomplete = () => { db.close(); resolve() }
          tx.onabort = () => { db.close(); reject(tx.error) }
        }
        request.onerror = () => reject(request.error)
      })

      const old = await storage.store.load(doc.meta.id)
      const s = base.idbBaseStore()
      await s.set('x', { text: 't', rev: 1 })
      return { title: old?.meta.title, entry: await s.get('x') }
    })
    expect(result).toEqual({ title: 'Old map', entry: { text: 't', rev: 1 } })
  })
})

test.describe('Cloud sync browser local storage', () => {
  test('lists stored map IDs and removes one map', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const { cloud, outline, storage } = window.storageTest
      const local = cloud.storeLocal()
      const a = outline.docFromOutline(outline.parseOutline('# A'))
      const b = outline.docFromOutline(outline.parseOutline('# B'))
      await storage.store.save(storage.prepareForSave(a))
      await storage.store.save(storage.prepareForSave(b))
      const before = (await local.ids()).sort()
      await local.remove(a.meta.id)
      return { before, after: await local.ids(), removed: await local.readText(a.meta.id), a: a.meta.id, b: b.meta.id }
    })
    expect(result.before).toEqual([result.a, result.b].sort())
    expect(result.after).toEqual([result.b])
    expect(result.removed).toBeNull()
  })

  test('serializes image names and stores the image bytes separately', async ({ page }) => {
    const result = await page.evaluate(async (png) => {
      const { cloud, outline, storage } = window.storageTest
      const local = cloud.storeLocal()
      const doc = outline.docFromOutline(outline.parseOutline('# Pics\n- Cat'))
      const cat = Object.values(doc.nodes).find((n) => n.text === 'Cat')!
      cat.image = { src: png, w: 1, h: 1 }
      await storage.store.save(storage.prepareForSave(doc))

      const text = (await local.readText(doc.meta.id))!
      const names = local.assetNames(text)
      const hasAsset = await local.hasAsset(names[0])
      const bytes = hasAsset ? Array.from((await local.readAsset(names[0])).slice(0, 4)) : []
      return { text, names, hasAsset, bytes }
    }, PNG)
    expect(result.names).toHaveLength(1)
    expect(result.names[0]).toMatch(/^[0-9a-f]{64}\.png$/)
    expect(result.text).not.toContain('data:image')
    expect(result.hasAsset).toBe(true)
    expect(result.bytes).toEqual([0x89, 0x50, 0x4e, 0x47])
  })

  test('round-trips an image-bearing file and restores the image', async ({ page }) => {
    const result = await page.evaluate(async (png) => {
      const { cloud, outline, storage } = window.storageTest
      const local = cloud.storeLocal()
      const doc = outline.docFromOutline(outline.parseOutline('# Pics\n- Cat'))
      const cat = Object.values(doc.nodes).find((n) => n.text === 'Cat')!
      cat.image = { src: png, w: 1, h: 1 }
      await storage.store.save(storage.prepareForSave(doc))

      const before = (await local.readText(doc.meta.id))!
      await local.remove(doc.meta.id)
      await local.writeText(doc.meta.id, before)
      const after = await local.readText(doc.meta.id)
      const restored = await storage.store.load(doc.meta.id)
      return { before, after, imageSrc: Object.values(restored!.nodes).find((n) => n.text === 'Cat')?.image?.src }
    }, PNG)
    expect(result.before).toBeTruthy()
    expect(result.after).toBe(result.before)
    expect(result.imageSrc).toBe(PNG)
  })

  test('stores a fetched asset by its name', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const local = window.storageTest.cloud.storeLocal()
      const name = 'a'.repeat(64) + '.png'
      const hadAsset = await local.hasAsset(name)
      await local.writeAsset(name, new Uint8Array([1, 2, 3]))
      return { hadAsset, bytes: Array.from(await local.readAsset(name)) }
    })
    expect(result).toEqual({ hadAsset: false, bytes: [1, 2, 3] })
  })

  test('preserves the timestamp from a synced file', async ({ page }) => {
    const updatedAt = await page.evaluate(async () => {
      const { cloud, outline, storage } = window.storageTest
      const local = cloud.storeLocal()
      const doc = outline.docFromOutline(outline.parseOutline('# Dated'))
      doc.meta.updatedAt = 123456
      await storage.store.save(storage.prepareForSave(doc))
      const text = (await local.readText(doc.meta.id))!
      await local.remove(doc.meta.id)
      await local.writeText(doc.meta.id, text)
      return (await storage.store.load(doc.meta.id))?.meta.updatedAt
    })
    expect(updatedAt).toBe(123456)
  })
})
