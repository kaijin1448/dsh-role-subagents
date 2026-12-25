import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

export const ROLE_KEYS = Object.freeze(['plan', 'exec', 'verify', 'reverse'])

export const ROLE_DEFS = Object.freeze({
  plan: {
    key: 'plan',
    label: '计划',
    toolName: 'subagent_plan',
    presetId: 'orch-plan',
    summary: '核实需求与现状、定不变量、拆解批次与依赖、写出可执行计划与验收标准',
  },
  exec: {
    key: 'exec',
    label: '执行',
    toolName: 'subagent_exec',
    presetId: 'orch-exec',
    summary: '按范围与不变量完成代码改动、自跑命令自验并汇报验证范围',
  },
  verify: {
    key: 'verify',
    label: '验收',
    toolName: 'subagent_verify',
    presetId: 'orch-verify',
    summary: '独立核对验收标准、亲自运行构建与测试并给出结论与证据',
  },
  reverse: {
    key: 'reverse',
    label: '反向验收',
    toolName: 'subagent_reverse',
    presetId: 'orch-reverse',
    summary: '专门试图推翻结论：攻击参数与契约边界、构造反例与属性探测、核查副作用并给最小复现',
  },
})

export const DEFAULT_ROLES = Object.freeze({
  plan: Object.freeze({ provider: 'inherit', model: '', reasoningEffort: 'default' }),
  exec: Object.freeze({ provider: 'inherit', model: '', reasoningEffort: 'default' }),
  verify: Object.freeze({ provider: 'inherit', model: '', reasoningEffort: 'default' }),
  reverse: Object.freeze({ provider: 'inherit', model: '', reasoningEffort: 'default' }),
})

export function defaultDataDir() {
  const envHome = process.env.DSH_HOME
  if (typeof envHome === 'string' && envHome.trim()) return path.join(envHome, 'storages', 'dsh-role-subagents')
  return path.join(os.homedir(), 'AppData', 'Roaming', 'dsh-desktop', 'harness', 'storages', 'dsh-role-subagents')
}

export function normalizeRole(raw, fallback = DEFAULT_ROLES.plan) {
  const r = raw && typeof raw === 'object' ? raw : {}
  let provider = typeof r.provider === 'string' ? r.provider.trim() : fallback.provider
  let model = typeof r.model === 'string' ? r.model.trim() : fallback.model
  let reasoningEffort = typeof r.reasoningEffort === 'string' && r.reasoningEffort.trim()
    ? r.reasoningEffort.trim()
    : (fallback.reasoningEffort || 'default')
  if (!provider) throw new Error('provider 不能为空（或选 inherit 跟随主会话）')
  if (provider === 'inherit') model = ''
  else if (!model) throw new Error('选定模型 provider=' + provider + ' 时 model 不能为空')
  if (!reasoningEffort) reasoningEffort = 'default'
  return { provider, model, reasoningEffort }
}

export function normalizeRoles(input, defaults = DEFAULT_ROLES) {
  const out = {}
  const src = input && typeof input === 'object' ? input : {}
  for (const k of ROLE_KEYS) out[k] = normalizeRole(src[k], defaults[k] || DEFAULT_ROLES[k])
  return out
}

export function createStore({ file, defaults = DEFAULT_ROLES }) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  let cache = null

  function loadFresh() {
    if (!fs.existsSync(file)) {
      const initial = normalizeRoles(defaults, defaults)
      const payload = { version: 1, roles: initial, updatedAt: new Date().toISOString() }
      writeAtomic(file, payload)
    }
    const text = fs.readFileSync(file, 'utf8')
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch (error) {
      throw new Error('角色配置 JSON 解析失败：' + (error && error.message ? error.message : String(error)))
    }
    const merged = normalizeRoles(parsed && parsed.roles, defaults)
    const st = fs.statSync(file)
    return { roles: merged, mtimeMs: st.mtimeMs, updatedAt: parsed && parsed.updatedAt ? String(parsed.updatedAt) : '' }
  }

  function getRoles() {
    try {
      cache = loadFresh()
    } catch (error) {
      if (cache) return JSON.parse(JSON.stringify(cache.roles))
      throw error
    }
    return JSON.parse(JSON.stringify(cache.roles))
  }

  function getUpdatedAt() {
    getRoles()
    return cache ? cache.updatedAt : ''
  }

  function saveRoles(next) {
    const current = getRoles()
    const mergedInput = {}
    for (const k of ROLE_KEYS) mergedInput[k] = (next && next[k] !== undefined) ? next[k] : current[k]
    const normalized = normalizeRoles(mergedInput, defaults)
    const updatedAt = new Date().toISOString()
    writeAtomic(file, { version: 1, roles: normalized, updatedAt })
    const st = fs.statSync(file)
    cache = { roles: normalized, mtimeMs: st.mtimeMs, updatedAt }
    return JSON.parse(JSON.stringify(normalized))
  }

  return { filePath: file, getRoles, getUpdatedAt, saveRoles, defaults: JSON.parse(JSON.stringify(defaults)) }
}

function writeAtomic(file, payload) {
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, file)
}
