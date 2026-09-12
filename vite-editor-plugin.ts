import fs from 'node:fs'
import path from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

const EDITOR_PREFIX = '/__editor'
const ADMIN_HEADER = 'x-natura-admin-token'

interface EditorPaths {
  root: string
  worldDir: string
  mapsDir: string
  itemsDir: string
  monstersDir: string
  shopsDir: string
  npcsDir: string
  questsDir: string
  encountersDir: string
  assetsDir: string
  manifestPath: string
}

function getPaths(root: string): EditorPaths {
  const worldDir = path.join(root, 'src', 'data', 'world')
  return {
    root,
    worldDir,
    mapsDir: path.join(worldDir, 'maps'),
    itemsDir: path.join(root, 'src', 'data', 'items', 'defs'),
    monstersDir: path.join(root, 'src', 'data', 'monsters', 'defs'),
    shopsDir: path.join(root, 'src', 'data', 'shops', 'defs'),
    npcsDir: path.join(root, 'src', 'data', 'npcs', 'defs'),
    questsDir: path.join(root, 'src', 'data', 'quests', 'defs'),
    encountersDir: path.join(root, 'src', 'data', 'encounters', 'defs'),
    assetsDir: path.join(root, 'public', 'assets', 'world'),
    manifestPath: path.join(worldDir, 'manifest.json'),
  }
}

function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res: import('node:http').ServerResponse, status: number, data: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

function sanitizeFilename(value: string): string | null {
  if (!/^[a-zA-Z0-9._-]+$/.test(value)) return null
  return value
}

function sanitizeItemId(value: string): string | null {
  if (!/^[a-z][a-z0-9_]*$/.test(value)) return null
  return value
}

function writeJsonFile(filePath: string, data: unknown): void {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function readJsonDefs(dir: string): unknown[] {
  if (!fs.existsSync(dir)) return []
  const items: unknown[] = []
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    try {
      items.push(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')))
    } catch (error) {
      console.warn(`Skipped def file ${file}:`, error)
    }
  }
  return items
}

export function editorPlugin(): Plugin {
  let paths: EditorPaths
  let adminToken = 'greenwood-dev'

  const assertAdmin = (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): boolean => {
    const token = req.headers[ADMIN_HEADER]
    if (token !== adminToken) {
      sendJson(res, 403, { ok: false, error: 'Admin access required.' })
      return false
    }
    return true
  }

  const handle = async (
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
    next: () => void,
  ): Promise<void> => {
    if (!req.url?.startsWith(EDITOR_PREFIX)) {
      next()
      return
    }

    const url = new URL(req.url, 'http://local')
    const pathname = url.pathname

    try {
      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/health`) {
        sendJson(res, 200, { ok: true, dev: true })
        return
      }

      if (!assertAdmin(req, res)) return

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/manifest`) {
        const raw = fs.readFileSync(paths.manifestPath, 'utf8')
        sendJson(res, 200, JSON.parse(raw))
        return
      }

      if (req.method === 'POST' && pathname === `${EDITOR_PREFIX}/manifest`) {
        const body = JSON.parse(await readBody(req))
        fs.writeFileSync(paths.manifestPath, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
        sendJson(res, 200, { ok: true })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/maps`) {
        const files = fs.readdirSync(paths.mapsDir).filter((f) => f.endsWith('.json'))
        sendJson(res, 200, { maps: files.map((f) => f.replace(/\.json$/, '')) })
        return
      }

      const mapMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/map/([a-z0-9_]+)$`))
      if (mapMatch) {
        const mapId = mapMatch[1]
        const mapPath = path.join(paths.mapsDir, `${mapId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(mapPath)) {
            sendJson(res, 404, { ok: false, error: 'Map not found.' })
            return
          }
          const raw = fs.readFileSync(mapPath, 'utf8')
          sendJson(res, 200, JSON.parse(raw))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req))
          ensureDir(paths.mapsDir)
          fs.writeFileSync(mapPath, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(mapPath)) fs.unlinkSync(mapPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      if (req.method === 'POST' && pathname === `${EDITOR_PREFIX}/asset`) {
        const body = JSON.parse(await readBody(req)) as {
          filename: string
          dataBase64: string
          asset: Record<string, unknown>
        }

        const filename = sanitizeFilename(body.filename)
        if (!filename) {
          sendJson(res, 400, { ok: false, error: 'Invalid filename.' })
          return
        }

        ensureDir(paths.assetsDir)
        const buffer = Buffer.from(body.dataBase64, 'base64')
        const filePath = path.join(paths.assetsDir, filename)
        fs.writeFileSync(filePath, buffer)

        const publicPath = `/assets/world/${filename}`
        const asset = { ...body.asset, source: 'file', path: publicPath }
        sendJson(res, 200, { ok: true, asset, path: publicPath })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/items`) {
        sendJson(res, 200, { items: readJsonDefs(paths.itemsDir) })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/monsters`) {
        sendJson(res, 200, { monsters: readJsonDefs(paths.monstersDir) })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/shops`) {
        sendJson(res, 200, { shops: readJsonDefs(paths.shopsDir) })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/npcs`) {
        sendJson(res, 200, { npcs: readJsonDefs(paths.npcsDir) })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/quests`) {
        sendJson(res, 200, { quests: readJsonDefs(paths.questsDir) })
        return
      }

      if (req.method === 'GET' && pathname === `${EDITOR_PREFIX}/encounters`) {
        sendJson(res, 200, { encounters: readJsonDefs(paths.encountersDir) })
        return
      }

      const itemMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/item/([a-z][a-z0-9_]*)$`))
      if (itemMatch) {
        const itemId = sanitizeItemId(itemMatch[1])
        if (!itemId) {
          sendJson(res, 400, { ok: false, error: 'Invalid item id.' })
          return
        }
        const itemPath = path.join(paths.itemsDir, `${itemId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(itemPath)) {
            sendJson(res, 404, { ok: false, error: 'Item not found.' })
            return
          }
          sendJson(res, 200, JSON.parse(fs.readFileSync(itemPath, 'utf8')))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { id?: string }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            sendJson(res, 400, { ok: false, error: 'Item body must be a single object.' })
            return
          }
          if (body.id && body.id !== itemId) {
            sendJson(res, 400, { ok: false, error: 'Item id must match the filename.' })
            return
          }
          ensureDir(paths.itemsDir)
          writeJsonFile(itemPath, { ...body, id: itemId })
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(itemPath)) fs.unlinkSync(itemPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      const monsterMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/monster/([a-z][a-z0-9_]*)$`))
      if (monsterMatch) {
        const monsterId = sanitizeItemId(monsterMatch[1])
        if (!monsterId) {
          sendJson(res, 400, { ok: false, error: 'Invalid monster id.' })
          return
        }
        const monsterPath = path.join(paths.monstersDir, `${monsterId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(monsterPath)) {
            sendJson(res, 404, { ok: false, error: 'Monster not found.' })
            return
          }
          sendJson(res, 200, JSON.parse(fs.readFileSync(monsterPath, 'utf8')))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { id?: string }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            sendJson(res, 400, { ok: false, error: 'Monster body must be a single object.' })
            return
          }
          if (body.id && body.id !== monsterId) {
            sendJson(res, 400, { ok: false, error: 'Monster id must match the filename.' })
            return
          }
          ensureDir(paths.monstersDir)
          writeJsonFile(monsterPath, { ...body, id: monsterId })
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(monsterPath)) fs.unlinkSync(monsterPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      const shopMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/shop/([a-z][a-z0-9_]*)$`))
      if (shopMatch) {
        const shopId = sanitizeItemId(shopMatch[1])
        if (!shopId) {
          sendJson(res, 400, { ok: false, error: 'Invalid shop id.' })
          return
        }
        const shopPath = path.join(paths.shopsDir, `${shopId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(shopPath)) {
            sendJson(res, 404, { ok: false, error: 'Shop not found.' })
            return
          }
          sendJson(res, 200, JSON.parse(fs.readFileSync(shopPath, 'utf8')))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { id?: string }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            sendJson(res, 400, { ok: false, error: 'Shop body must be a single object.' })
            return
          }
          if (body.id && body.id !== shopId) {
            sendJson(res, 400, { ok: false, error: 'Shop id must match the filename.' })
            return
          }
          ensureDir(paths.shopsDir)
          writeJsonFile(shopPath, { ...body, id: shopId })
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(shopPath)) fs.unlinkSync(shopPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      const npcMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/npc/([a-z][a-z0-9_]*)$`))
      if (npcMatch) {
        const npcId = sanitizeItemId(npcMatch[1])
        if (!npcId) {
          sendJson(res, 400, { ok: false, error: 'Invalid NPC id.' })
          return
        }
        const npcPath = path.join(paths.npcsDir, `${npcId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(npcPath)) {
            sendJson(res, 404, { ok: false, error: 'NPC not found.' })
            return
          }
          sendJson(res, 200, JSON.parse(fs.readFileSync(npcPath, 'utf8')))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { id?: string }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            sendJson(res, 400, { ok: false, error: 'NPC body must be a single object.' })
            return
          }
          if (body.id && body.id !== npcId) {
            sendJson(res, 400, { ok: false, error: 'NPC id must match the filename.' })
            return
          }
          ensureDir(paths.npcsDir)
          writeJsonFile(npcPath, { ...body, id: npcId })
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(npcPath)) fs.unlinkSync(npcPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      const questMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/quest/([a-z][a-z0-9_]*)$`))
      if (questMatch) {
        const questId = sanitizeItemId(questMatch[1])
        if (!questId) {
          sendJson(res, 400, { ok: false, error: 'Invalid quest id.' })
          return
        }
        const questPath = path.join(paths.questsDir, `${questId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(questPath)) {
            sendJson(res, 404, { ok: false, error: 'Quest not found.' })
            return
          }
          sendJson(res, 200, JSON.parse(fs.readFileSync(questPath, 'utf8')))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { id?: string }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            sendJson(res, 400, { ok: false, error: 'Quest body must be a single object.' })
            return
          }
          if (body.id && body.id !== questId) {
            sendJson(res, 400, { ok: false, error: 'Quest id must match the filename.' })
            return
          }
          ensureDir(paths.questsDir)
          writeJsonFile(questPath, { ...body, id: questId })
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(questPath)) fs.unlinkSync(questPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      const encounterMatch = pathname.match(new RegExp(`^${EDITOR_PREFIX}/encounter/([a-z][a-z0-9_]*)$`))
      if (encounterMatch) {
        const encounterId = sanitizeItemId(encounterMatch[1])
        if (!encounterId) {
          sendJson(res, 400, { ok: false, error: 'Invalid encounter table id.' })
          return
        }
        const encounterPath = path.join(paths.encountersDir, `${encounterId}.json`)

        if (req.method === 'GET') {
          if (!fs.existsSync(encounterPath)) {
            sendJson(res, 404, { ok: false, error: 'Encounter table not found.' })
            return
          }
          sendJson(res, 200, JSON.parse(fs.readFileSync(encounterPath, 'utf8')))
          return
        }

        if (req.method === 'POST') {
          const body = JSON.parse(await readBody(req)) as { id?: string }
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            sendJson(res, 400, { ok: false, error: 'Encounter body must be a single object.' })
            return
          }
          if (body.id && body.id !== encounterId) {
            sendJson(res, 400, { ok: false, error: 'Encounter id must match the filename.' })
            return
          }
          ensureDir(paths.encountersDir)
          writeJsonFile(encounterPath, { ...body, id: encounterId })
          sendJson(res, 200, { ok: true })
          return
        }

        if (req.method === 'DELETE') {
          if (fs.existsSync(encounterPath)) fs.unlinkSync(encounterPath)
          sendJson(res, 200, { ok: true })
          return
        }
      }

      sendJson(res, 404, { ok: false, error: 'Unknown editor route.' })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Editor server error'
      sendJson(res, 500, { ok: false, error: message })
    }
  }

  return {
    name: 'rpg-natura-editor',
    configResolved(config) {
      paths = getPaths(config.root)
      adminToken = process.env.NATURA_ADMIN_TOKEN ?? 'greenwood-dev'
      ensureDir(paths.mapsDir)
      ensureDir(paths.itemsDir)
      ensureDir(paths.monstersDir)
      ensureDir(paths.shopsDir)
      ensureDir(paths.npcsDir)
      ensureDir(paths.questsDir)
      ensureDir(paths.encountersDir)
      ensureDir(paths.assetsDir)
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        void handle(req, res, next)
      })
    },
  }
}
