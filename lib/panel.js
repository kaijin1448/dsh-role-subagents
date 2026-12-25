import { buildCatalog, validateRoleRoute } from './catalog.js'
import { ROLE_DEFS, ROLE_KEYS } from './store.js'

export const PANEL_PATH = '/role-subagents/panel'

export function createPanelHandler({ ctx, store }) {
  async function snapshot(forceCatalog) {
    let catalog
    try {
      catalog = await withTimeout(buildCatalog(ctx, !!forceCatalog), 15000, { ok: false, error: '模型目录加载超时，请点「刷新模型列表」重试', groups: [] })
    } catch (error) {
      catalog = { ok: false, error: error instanceof Error ? error.message : String(error), groups: [] }
    }
    return {
      roles: store.getRoles(),
      catalog,
      updatedAt: store.getUpdatedAt(),
      roleDefs: ROLE_KEYS.map((k) => ({
        key: k,
        label: ROLE_DEFS[k].label,
        toolName: ROLE_DEFS[k].toolName,
        summary: ROLE_DEFS[k].summary,
      })),
    }
  }

  async function handleAction(body, url) {
    const force = !!(url && String(url).includes('refresh=1'))
    if (!body || body.action !== 'save') {
      return { status: 200, body: { ok: true, state: await snapshot(force) } }
    }
    try {
      const current = store.getRoles()
      const next = {}
      const incoming = body.roles && typeof body.roles === 'object' ? body.roles : {}
      for (const k of ROLE_KEYS) next[k] = incoming[k] !== undefined ? incoming[k] : current[k]
      const { normalizeRoles } = await import('./store.js')
      const normalized = normalizeRoles(next)
      for (const k of ROLE_KEYS) {
        await validateRoleRoute(ctx, ROLE_DEFS[k].label + '角色', normalized[k])
      }
      store.saveRoles(normalized)
      return { status: 200, body: { ok: true, notice: '已保存，下一次派活立即生效', state: await snapshot(false) } }
    } catch (error) {
      return { status: 200, body: { ok: false, error: error instanceof Error ? error.message : String(error), state: await snapshot(false) } }
    }
  }

  return async function handle(req, res) {
    try {
      const rawUrl = String(req.url || PANEL_PATH)
      const url = rawUrl.startsWith('http') ? rawUrl : ('http://127.0.0.1' + rawUrl)
      const parsed = new URL(url)
      if (req.method === 'GET' || req.method === 'HEAD') {
        const state = await snapshot(parsed.search.includes('refresh=1'))
        sendJson(res, 200, { ok: true, state })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: '只支持 GET 与 POST' })
        return
      }
      if (!sameOrigin(req)) {
        sendJson(res, 403, { ok: false, error: '只接受同源请求' })
        return
      }
      const type = String((req.headers && req.headers['content-type']) || '')
      if (!type.toLowerCase().includes('application/json')) {
        sendJson(res, 415, { ok: false, error: '请求体必须是 application/json' })
        return
      }
      const body = await readJson(req)
      const result = await handleAction(body, url)
      sendJson(res, result.status, result.body)
    } catch (error) {
      sendJson(res, typeof error.statusCode === 'number' ? error.statusCode : 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  }
}

function sendJson(res, status, payload) {
  const text = JSON.stringify(payload)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(text)
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 262144) {
        reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        reject(Object.assign(new Error('JSON 格式错误'), { statusCode: 400 }))
      }
    })
    req.on('error', reject)
  })
}

function sameOrigin(req) {
  const origin = req.headers && req.headers.origin
  if (!origin) return true
  const host = (req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || ''
  try { return new URL(origin).host === host } catch { return false }
}

function withTimeout(promise, ms, fallback) {
  let timer
  return Promise.race([
    promise.finally(() => { if (timer) clearTimeout(timer) }),
    new Promise((resolve) => { timer = setTimeout(() => resolve(fallback), ms);  }),
  ])
}
