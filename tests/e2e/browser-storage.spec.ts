import { expect, test, type Page } from '@playwright/test'

type StorageModules = {
  outline: typeof import('../../src/core/outline')
  storage: typeof import('../../src/io/storage')
}

declare global {
  interface Window {
    storageTest: StorageModules
  }
}

const OUTLINE_MODULE = '/src/core/outline.ts'
const STORAGE_MODULE = '/src/io/storage.ts'

// A real 1px PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const ASSET_NAME = 'a'.repeat(64) + '.bin'
const ASSET_BYTES = [0, 127, 128, 255]

test.beforeEach(async ({ page }) => {
  // Use a fresh browser context without letting the app open the database first.
  await page.route('**/__storage-test__', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="en"><title>Storage tests</title></html>',
  }))
  await page.goto('/__storage-test__')
})

async function loadStorageModules(page: Page) {
  await page.evaluate(async (paths) => {
    const [outline, storage] = await Promise.all([import(paths.outline), import(paths.storage)])
    window.storageTest = { outline, storage }
  }, { outline: OUTLINE_MODULE, storage: STORAGE_MODULE })
}

test.describe('Local IndexedDB storage', () => {
  test.beforeEach(({ page }) => loadStorageModules(page))

  test('lists, opens, updates, and removes local maps', async ({ page }) => {
    const result = await page.evaluate(async (png) => {
      const { outline, storage } = window.storageTest
      const a = outline.docFromOutline(outline.parseOutline('# 相册\n- 小猫'))
      const b = outline.docFromOutline(outline.parseOutline('# 待办'))
      const cat = Object.values(a.nodes).find((n) => n.text === '小猫')!
      cat.image = { src: png, w: 1, h: 1 }
      a.meta.updatedAt = 123456
      await storage.store.save(storage.prepareForSave(a))
      await storage.store.save(storage.prepareForSave(b))

      const titles = (await storage.store.list()).map((meta) => meta.title)
      const original = await storage.store.load(a.meta.id)
      a.nodes[a.root].text = '照片'
      await storage.store.save(storage.prepareForSave(a))
      const updated = await storage.store.load(a.meta.id)
      await storage.store.remove(b.meta.id)

      return {
        titles,
        updatedAt: original?.meta.updatedAt,
        image: original?.nodes[cat.id]?.image,
        updatedTitle: updated?.meta.title,
        remaining: (await storage.store.list()).map((meta) => meta.title),
        removed: await storage.store.load(b.meta.id),
      }
    }, PNG)

    expect(new Set(result.titles)).toEqual(new Set(['相册', '待办']))
    expect(result.updatedAt).toBe(123456)
    expect(result.image).toEqual({ src: PNG, w: 1, h: 1 })
    expect(result.updatedTitle).toBe('照片')
    expect(result.remaining).toEqual(['照片'])
    expect(result.removed).toBeNull()
  })

  test('stores and reads binary attachments by name', async ({ page }) => {
    const result = await page.evaluate(async ({ name, bytes }) => {
      const { assetIO } = window.storageTest.storage
      const existed = await assetIO.exists(name)
      await assetIO.save(name, new Uint8Array(bytes))
      return {
        existed,
        exists: await assetIO.exists(name),
        bytes: Array.from(await assetIO.load(name)),
      }
    }, { name: ASSET_NAME, bytes: ASSET_BYTES })

    expect(result).toEqual({ existed: false, exists: true, bytes: ASSET_BYTES })
  })

  test('saves, lists, and removes templates independently of maps', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const { outline, storage } = window.storageTest
      const doc = outline.docFromOutline(outline.parseOutline('# 一周计划\n- 周一'))
      const templateId = 'weekly'
      await storage.store.save(storage.prepareForSave(doc))
      await storage.templateStore.save(templateId, doc)
      const templates = (await storage.templateStore.list()).map(({ id, doc }) => ({
        id,
        title: doc.meta.title,
        nodes: Object.values(doc.nodes).map((n) => n.text),
      }))
      await storage.templateStore.remove(templateId)
      return { templates, remaining: await storage.templateStore.list(), mapTitle: (await storage.store.load(doc.meta.id))?.meta.title }
    })

    expect(result.templates).toEqual([{ id: 'weekly', title: '一周计划', nodes: ['一周计划', '周一'] }])
    expect(result.remaining).toEqual([])
    expect(result.mapTitle).toBe('一周计划')
  })
})

for (const version of [3, 4]) {
  test(`reads maps, assets, and templates from IndexedDB version ${version}`, async ({ page }) => {
    // Write the old format before loading the application's storage module.
    const mapId = await page.evaluate(async ({ version, outlinePath, assetName, assetBytes }) => {
      const { docFromOutline, parseOutline } = await import(outlinePath) as StorageModules['outline']
      const map = docFromOutline(parseOutline('# 旧导图\n- 保留此节点'))
      const template = docFromOutline(parseOutline('# 旧模板'))
      const stores = ['maps', 'assets', 'templates']
      if (version === 4) stores.push('syncbase')

      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('mindroot', version)
        request.onupgradeneeded = () => {
          for (const name of stores) request.result.createObjectStore(name)
        }
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction(stores, 'readwrite')
          tx.objectStore('maps').put(map, map.meta.id)
          tx.objectStore('assets').put(new Uint8Array(assetBytes), assetName)
          tx.objectStore('templates').put(template, 'old-template')
          if (version === 4) tx.objectStore('syncbase').put(5, 'meta:cursor')
          tx.oncomplete = () => { db.close(); resolve() }
          tx.onabort = () => { db.close(); reject(tx.error) }
        }
        request.onerror = () => reject(request.error)
      })
      return map.meta.id
    }, { version, outlinePath: OUTLINE_MODULE, assetName: ASSET_NAME, assetBytes: ASSET_BYTES })

    await loadStorageModules(page)
    const result = await page.evaluate(async ({ id, assetName }) => {
      const { storage } = window.storageTest
      const map = await storage.store.load(id)
      const templates = (await storage.templateStore.list()).map(({ id, doc }) => ({ id, title: doc.meta.title }))
      const bytes = Array.from(await storage.assetIO.load(assetName))
      const version = await new Promise<number>((resolve, reject) => {
        const request = indexedDB.open('mindroot')
        request.onsuccess = () => {
          const db = request.result
          resolve(db.version)
          db.close()
        }
        request.onerror = () => reject(request.error)
      })
      return { version, title: map?.meta.title, nodes: Object.values(map?.nodes ?? {}).map((n) => n.text), templates, bytes }
    }, { id: mapId, assetName: ASSET_NAME })

    expect(result).toEqual({
      version: 4,
      title: '旧导图',
      nodes: ['旧导图', '保留此节点'],
      templates: [{ id: 'old-template', title: '旧模板' }],
      bytes: ASSET_BYTES,
    })
  })
}
