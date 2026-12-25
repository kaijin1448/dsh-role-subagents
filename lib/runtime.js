import { ROLE_PRESETS, ORCHESTRATOR_PRESET_ID } from './presets.js'
import { buildOrchestratorPreset } from './orchestrator-preset.js'

export const ROLE_TOOLS_ENTRY_ID = 'role-subagent-tools'
const ROSTER_STATE_KEY = Symbol.for('dsh.hide-internal-orch-presets')

// Resolve by package subpath (works through the profile's node_modules without file:// path encoding issues).
export const DEFAULT_TOOLS_MODULE_NAME = 'dsh-role-subagents/tools'
export const DEFAULT_TOOLS_MODULE_URL = DEFAULT_TOOLS_MODULE_NAME

function isOurToolsOptions(opts) {
  if (!opts || typeof opts !== 'object') return false
  if (opts.id === ROLE_TOOLS_ENTRY_ID) return true
  const n = typeof opts.name === 'string' ? opts.name : ''
  return n === 'dsh-role-subagents/tools' || /dsh-role-subagents[\\/]lib[\\/]tools\.js$/i.test(n) || /dsh-role-subagents[\\/]tools\.js$/i.test(n)
}

function treeHasOurTools(tree) {
  if (!tree || typeof tree.entries !== 'function') return false
  for (const entry of tree.entries()) {
    if (isOurToolsOptions(entry && entry.options)) return true
  }
  return false
}

/**
 * Hide internal role presets from agentPresets.list() (mode dropdown) while keeping
 * them mountable by id via definitions / retain(). Interoperates with an external
 * hide-internal-orch-presets plugin through the shared symbol state.
 */
function createRosterFilter(getRegistry, presetIds, logger) {
  let attachedRegistry = null
  let attachedSt = null
  let addedIds = null
  let createdWrapper = false

  function ensureWrapper(reg) {
    const existing = reg[ROSTER_STATE_KEY]
    if (existing) return { st: existing, created: false }
    const originalList = reg.list
    const ids = new Set()
    const filteredList = async function (...args) {
      const rows = await originalList.apply(this, args)
      return Array.isArray(rows) ? rows.filter((row) => !ids.has(row && row.id)) : rows
    }
    const st = { originalList, ids, filteredList }
    Object.defineProperty(reg, ROSTER_STATE_KEY, { value: st, configurable: true })
    reg.list = filteredList
    return { st, created: true }
  }

  function attach() {
    const registry = getRegistry()
    if (!registry || typeof registry.list !== 'function') return
    const isCurrentWrapper = attachedRegistry === registry && attachedSt &&
      registry[ROSTER_STATE_KEY] === attachedSt &&
      (registry.list === attachedSt.filteredList || registry.list === attachedSt.list)
    if (isCurrentWrapper) {
      for (const id of presetIds) {
        if (!attachedSt.ids.has(id)) addedIds.push(id)
        attachedSt.ids.add(id)
      }
      return
    }
    // First attach, or an external wrapper shared earlier was removed underneath us: (re)ensure our filter is active.
    attachedRegistry = null
    attachedSt = null
    const { st, created } = ensureWrapper(registry)
    createdWrapper = created
    attachedRegistry = registry
    attachedSt = st
    addedIds = []
    for (const id of presetIds) {
      if (!st.ids.has(id)) addedIds.push(id)
      st.ids.add(id)
    }
  }

  function detach() {
    if (!attachedRegistry || !attachedSt) return
    try {
      for (const id of addedIds || []) attachedSt.ids.delete(id)
      const isCurrentWrapper = attachedRegistry[ROSTER_STATE_KEY] === attachedSt &&
        (attachedRegistry.list === attachedSt.filteredList || attachedRegistry.list === attachedSt.list)
      if (createdWrapper && isCurrentWrapper && attachedSt.ids.size === 0) {
        attachedRegistry.list = attachedSt.originalList
        try { delete attachedRegistry[ROSTER_STATE_KEY] } catch { attachedRegistry[ROSTER_STATE_KEY] = undefined }
      }
    } catch (e) {
      logger.warn('dsh-role-subagents: 恢复角色下拉列表失败：' + ((e && e.message) || e))
    }
    attachedRegistry = null
    attachedSt = null
    addedIds = null
  }

  return { attach, detach }
}

/**
 * Register bundled orchestrator preset (when missing) + role sub-presets and attach role tools
 * into the orchestrator preset at runtime. Idempotent: pre-existing declarations are left untouched.
 */
export function createRuntimeBridge(ctx, options = {}) {
  const dir = options.dataDir
  const presets = options.presets || ROLE_PRESETS
  const orchestratorId = options.orchestratorPresetId || ORCHESTRATOR_PRESET_ID
  const bundledOrchestrator = options.bundledOrchestrator !== false
  const orchestratorDef = options.orchestratorPreset || buildOrchestratorPreset()
  const toolsModuleUrl = options.toolsModuleName || options.toolsModuleUrl || DEFAULT_TOOLS_MODULE_NAME
  const logger = (ctx && ctx.logger) || { info() {}, warn() {} }

  function getRegistry() {
    if (typeof options.registryGetter === 'function') {
      const r = options.registryGetter()
      return r && typeof r.register === 'function' ? r : null
    }
    try {
      const reg = ctx && typeof ctx.get === 'function' ? ctx.get('agentPresets') : null
      return reg && typeof reg.register === 'function' ? reg : null
    } catch { return null }
  }

  const rosterFilter = options.hideInternalFromRoster === false
    ? null
    : createRosterFilter(getRegistry, options.hiddenPresetIds || presets.map((p) => p.id), logger)

  const ownedPresetDisposers = []
  const ownedTrees = []
  let timer = null
  let inFlight = false
  let stopped = false
  let lastError = null

  function reportIssue(key, msg) {
    if (lastError === msg) return
    lastError = msg
    logger.warn('dsh-role-subagents: ' + msg)
  }

  async function syncOnce() {
    if (stopped || inFlight) return { ok: false, reason: 'busy-or-stopped' }
    inFlight = true
    try {
      const registry = getRegistry()
      if (!registry) return { ok: false, reason: 'no-registry' }
      if (rosterFilter) {
        try { rosterFilter.attach() } catch (e) { reportIssue('roster', '隐藏内部预设失败：' + ((e && e.message) || e)) }
      }
      const initial = bundledOrchestrator
        ? [{ id: orchestratorId, def: orchestratorDef }, ...presets.map((def) => ({ id: def.id, def }))]
        : presets.map((def) => ({ id: def.id, def }))

      for (const item of initial) {
        const defs = registry.definitions
        if (defs && typeof defs.has === 'function' && defs.has(item.id)) continue
        try {
          const dispose = await registry.register(item.def)
          ownedPresetDisposers.push(dispose)
        } catch (error) {
          const msg = String((error && error.message) || error)
          if (/Duplicate agent preset/i.test(msg)) continue
          throw error
        }
      }

      const defs = registry.definitions
      const record = defs && typeof defs.get === 'function' ? defs.get(orchestratorId) : undefined
      if (!record) {
        reportIssue('no-orchestrator', 'orchestrator 预设未就绪，角色派活工具等待挂载')
        return { ok: false, reason: 'no-orchestrator' }
      }
      if (record.ready && typeof record.ready.then === 'function') await record.ready
      if (stopped) return { ok: false, reason: 'stopped' }
      // Fast path first: once our tools are mounted, skip the expensive full-tree diagnostic.
      const preTree = record.generation && record.generation.mount && record.generation.mount.tree
      if (preTree && treeHasOurTools(preTree)) {
        if (lastError !== null) logger.info('dsh-role-subagents: orchestrator 角色工具已就绪')
        lastError = null
        return { ok: true, attached: 'existing' }
      }
      if (typeof registry.diagnostic === 'function') {
        const broken = await registry.diagnostic(record)
        if (broken !== undefined) {
          reportIssue('broken-orchestrator', 'orchestrator 预设加载异常：' + String(broken))
          return { ok: false, reason: 'broken-orchestrator', error: String(broken) }
        }
      }
      const tree = preTree || (record.generation && record.generation.mount && record.generation.mount.tree)
      if (!tree || typeof tree.create !== 'function') {
        reportIssue('no-tree', 'orchestrator 预设树尚未就绪，角色派活工具等待挂载')
        return { ok: false, reason: 'no-tree' }
      }

      if (treeHasOurTools(tree)) {
        if (lastError !== null) logger.info('dsh-role-subagents: orchestrator 角色工具已就绪')
        lastError = null
        return { ok: true, attached: 'existing' }
      }
      try {
        await tree.create({ id: ROLE_TOOLS_ENTRY_ID, name: toolsModuleUrl, config: { dataDir: dir } })
        ownedTrees.push({ tree, id: ROLE_TOOLS_ENTRY_ID })
        if (lastError !== null) logger.info('dsh-role-subagents: 已挂载 orchestrator 角色工具')
        lastError = null
        return { ok: true, attached: 'created' }
      } catch (error) {
        if (treeHasOurTools(tree)) {
          lastError = null
          return { ok: true, attached: 'existing' }
        }
        throw error
      }
    } catch (error) {
      const msg = String((error && error.message) || error)
      if (msg !== lastError) {
        lastError = msg
        logger.warn('dsh-role-subagents: 运行时角色装配暂缓（' + msg + '）')
      }
      return { ok: false, reason: 'error', error: msg }
    } finally {
      inFlight = false
    }
  }

  function start(intervalMs = 15000) {
    if (timer || stopped) return
    syncOnce().catch(() => {})
    timer = setInterval(() => { syncOnce().catch(() => {}) }, intervalMs)
    if (typeof timer.unref === 'function') timer.unref()
  }

  async function stop() {
    if (stopped) return
    stopped = true
    if (timer) { clearInterval(timer); timer = null }
    if (rosterFilter) rosterFilter.detach()
    for (const item of ownedTrees.splice(0)) {
      try {
        if (item.tree && typeof item.tree.resolve === 'function') {
          try { item.tree.resolve(item.id); item.tree.remove(item.id) } catch {}
        }
      } catch {}
    }
    for (const dispose of ownedPresetDisposers.splice(0).reverse()) {
      try { await dispose() } catch {}
    }
  }

  return { syncOnce, start, stop }
}
