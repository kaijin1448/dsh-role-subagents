// Orchestrator guard and tool-catalog mask for the `orchestrator` preset.
// Shipped inside this package; also installed from index.js on the host plane so it applies
// even when a profile statically declares `preset-orchestrator` with an older local enforce file.
//
// Safety invariant (learned from a real lock-up): a Session's header `agentPreset` is creation
// metadata and does NOT update when the user switches the live preset (`agent-preset/selected`).
// So this guard reads the LIVE composed preset through `agentPresets.composedPreset(agent.ctx)`.
// Registry visibility is only a provisional check: AgentLoop.buildRequest() records the actual
// model-facing schemas in request/header.tools, and that request surface is authoritative. If the
// live preset is not `orchestrator`, or the role tools are missing from the real request, the guard
// FAILS OPEN and removes any stale mask instead of locking the dialog out of every tool.
//
// Permission model: root is hard-denied every work tool and every non-role tool; only the three
// synchronous role tools plus a tiny meta allowlist may reach it. Role workers keep their full
// work/skill/Office/REA toolset but are denied messaging/interactive/external-delegation tools.

export const name = 'orchestrator-enforce'

export const ROOT_ALLOWED_TOOLS = Object.freeze([
  'subagent_plan', 'subagent_exec', 'subagent_verify',
  'todo_write', 'ask_user_question', 'exit_plan_mode',
  'get_goal', 'update_goal',
  'memory_search', 'memory_write', 'memory_status',
  'skill',
])
const ROOT_ALLOWED_SET = new Set(ROOT_ALLOWED_TOOLS)
export const ROLE_TOOLS = Object.freeze(['subagent_plan', 'subagent_exec', 'subagent_verify'])

// Known work/bypass tools always included in the root mask even before enumeration.
export const ROOT_HARD_DENY_TOOLS = Object.freeze([
  'read', 'write', 'edit', 'apply_patch', 'glob', 'grep',
  'pwsh', 'bash', 'run_code', 'read_image', 'modlens_read_image',
  'web_search', 'web_fetch', 'cua', 'cua_run_code',
  'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch',
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  'subagent_codex', 'subagent_claude_code',
  'wait_agent', 'list_agents', 'send_message', 'interrupt_agent',
  'create_goal', 'codebuddy_ask',
])

// Role workers (orch-plan / orch-exec / orch-verify): self-contained one-shot execution.
export const WORKER_DENIED_TOOLS = Object.freeze([
  'send_message', 'create_goal', 'update_goal', 'get_goal',
  'wait_agent', 'list_agents', 'interrupt_agent',
  'subagent', 'subagent_fork', 'subagent_codex', 'subagent_claude_code',
  'workflow', 'ralph',
  'mcp__context-mode__ctx_resume',
  'ask_user_question', 'codebuddy_ask',
])
const WORKER_DENY_SET = new Set(WORKER_DENIED_TOOLS)

const INSTALLED_KEY = Symbol.for('dsh-role-subagents.orchestratorGuard.v4')

function headerOf(agent) {
  try {
    return agent && agent.session && agent.session.header
  } catch {
    return undefined
  }
}

function depthOf(header) {
  return header && typeof header.delegationDepth === 'number' ? header.delegationDepth : 0
}

/** LIVE preset id. Header `agentPreset` is creation metadata and goes stale after a preset switch. */
function livePresetId(agent) {
  try {
    const presets = agent && agent.ctx && typeof agent.ctx.get === 'function' ? agent.ctx.get('agentPresets') : null
    const id = presets && typeof presets.composedPreset === 'function' ? presets.composedPreset(agent.ctx) : undefined
    if (typeof id === 'string' && id.length > 0) return id
  } catch {}
  const h = headerOf(agent)
  return h && typeof h.agentPreset === 'string' ? h.agentPreset : undefined
}

function visibleToolNames(ctx, agent) {
  const candidates = [
    () => agent && agent.ctx && agent.ctx.tools && typeof agent.ctx.tools.getAll === 'function' ? agent.ctx.tools.getAll(agent) : null,
    () => ctx && ctx.tools && typeof ctx.tools.getAll === 'function' ? ctx.tools.getAll(agent) : null,
  ]
  for (const fn of candidates) {
    try {
      const list = fn()
      if (Array.isArray(list) && list.length > 0) {
        return list.map((t) => (t && typeof t.name === 'string' ? t.name : '')).filter(Boolean)
      }
    } catch {}
  }
  return []
}

function requestHeaderOf(agent) {
  try {
    return agent && agent.session && typeof agent.session.requestHeader === 'function'
      ? agent.session.requestHeader()
      : undefined
  } catch {
    return undefined
  }
}

function namesFromRequestHeader(header) {
  if (!header || typeof header !== 'object') return undefined
  const tools = Array.isArray(header.tools) ? header.tools : []
  return tools.map((t) => (t && typeof t.name === 'string' ? t.name : '')).filter(Boolean)
}

function namesFromToolStep(exec, agent) {
  try {
    const step = exec && exec.toolStep
    if (!step || step.agent !== agent || !Array.isArray(step.declarations)) return undefined
    return step.declarations.map((t) => (t && typeof t.name === 'string' ? t.name : '')).filter(Boolean)
  } catch {
    return undefined
  }
}

function hasRoleTools(names) {
  const set = names instanceof Set ? names : new Set(names || [])
  return ROLE_TOOLS.every((n) => set.has(n))
}

/** Strict allowlist mask: deny every visible tool that is not in ROOT_ALLOWED_TOOLS (+ known hard denials). */
export function computeRootMask(visibleNames) {
  const deny = new Set(ROOT_HARD_DENY_TOOLS)
  for (const n of visibleNames || []) {
    if (!n || ROOT_ALLOWED_SET.has(n)) continue
    deny.add(n)
  }
  return [...deny]
}

export function computeWorkerMask(visibleNames) {
  void visibleNames
  return [...WORKER_DENIED_TOOLS]
}

export function installOrchestratorGuard(ctx) {
  if (!ctx || typeof ctx !== 'object') return
  try {
    if (ctx[INSTALLED_KEY]) return
  } catch {}

  const visibleCache = new Map()
  const requestToolsCache = new Map()
  const rolePresenceWarned = new Set()

  const refreshVisible = (agent) => {
    const names = visibleToolNames(ctx, agent)
    visibleCache.set(agent.id, new Set(names))
    return names
  }
  const cachedNames = (agent) => {
    let set = visibleCache.get(agent.id)
    if (!set) {
      refreshVisible(agent)
      set = visibleCache.get(agent.id) || new Set()
    }
    return set
  }
  const refreshRequestTools = (agent, header) => {
    if (!agent || !agent.id) return undefined
    const names = namesFromRequestHeader(header)
    if (!names) {
      requestToolsCache.delete(agent.id)
      return undefined
    }
    const set = new Set(names)
    requestToolsCache.set(agent.id, set)
    return set
  }
  const actualRequestNames = (agent, exec) => {
    if (agent && agent.id && requestToolsCache.has(agent.id)) return requestToolsCache.get(agent.id)
    const fromHeader = refreshRequestTools(agent, requestHeaderOf(agent))
    if (fromHeader) return fromHeader
    const fromStep = namesFromToolStep(exec, agent)
    return fromStep ? new Set(fromStep) : null
  }
  const isRootOrchestrator = (agent, exec) => {
    const h = headerOf(agent)
    if (!h || depthOf(h) !== 0) return false
    if (livePresetId(agent) !== 'orchestrator') return false
    // The last real request header wins over the earlier registry snapshot. Before the first header,
    // ToolStep is the next-best source; getAll() is only the provisional fallback for catalog masking.
    const actualNames = actualRequestNames(agent, exec)
    if (!hasRoleTools(actualNames || cachedNames(agent))) {
      if (!rolePresenceWarned.has(agent.id)) {
        rolePresenceWarned.add(agent.id)
        try { ctx.logger?.warn?.('dsh-role-subagents: orchestrator preset is live but role tools are not in the actual model request yet; strict root guard is disabled for it until they appear.') } catch {}
      }
      return false
    }
    return true
  }
  const isRoleWorker = (agent) => {
    const h = headerOf(agent)
    if (!h || depthOf(h) < 1) return false
    const id = livePresetId(agent)
    return typeof id === 'string' && id.startsWith('orch-')
  }

  const denyReasonFor = (toolName, agent, exec) => {
    if (isRootOrchestrator(agent, exec)) {
      if (ROOT_ALLOWED_SET.has(toolName)) return null
      return 'This dialog is the ROOT ORCHESTRATOR: tool "' + toolName + '" is disabled for it — root does not do work itself. ' +
        'Dispatch every lookup, edit, command or verification through the synchronous role tools: ' +
        'subagent_plan (read-only scout/investigation or compact plan), subagent_exec (implementation/fix slices), ' +
        'subagent_verify (independent check). They block until the worker finishes and return the structured report directly. ' +
        'Generic subagent/workflow/ralph, wait_agent/list_agents/send_message, create_goal, codebuddy_ask and all work tools ' +
        '(read/write/edit/apply_patch/glob/grep/pwsh/shell/web/image/CUA/MCP code execution) are disabled for root.'
    }
    if (isRoleWorker(agent) && WORKER_DENY_SET.has(toolName)) {
      return 'You are a delegated role worker: tool "' + toolName + '" is disabled for role workers. ' +
        'Do not message the parent mid-run, ask the user interactively, chase Timeline IDs, resume context-mode state, or spawn subagents. ' +
        'Complete the task directly and put your full structured final message (STATUS/VERDICT receipt) in your one final assistant reply.'
    }
    return null
  }

  if (typeof ctx.on === 'function') {
    ctx.on('tools/pre-execute', async (exec, next) => {
      const nameStr = exec && exec.name
      if (!nameStr) return next()
      const reason = denyReasonFor(nameStr, exec.agent, exec)
      if (reason) return { kind: 'deny', reason }
      return next()
    })

    const masks = new Map()
    const syncMask = (agent) => {
      try {
        if (!agent || !agent.id || !agent.ctx || !agent.ctx.tools || typeof agent.ctx.tools.restrict !== 'function') return
        refreshVisible(agent)
        const root = isRootOrchestrator(agent)
        const worker = !root && isRoleWorker(agent)
        const desired = root ? 'root' : worker ? 'worker' : null
        const prev = masks.get(agent.id)
        if (!desired) {
          if (prev) { try { prev.dispose() } catch {} ; masks.delete(agent.id) }
          return
        }
        const deny = root ? computeRootMask([...cachedNames(agent)]) : computeWorkerMask([...cachedNames(agent)])
        const signature = deny.join('\n')
        if (prev && prev.kind === desired && prev.signature === signature) return
        if (prev) { try { prev.dispose() } catch {} }
        const safeDeny = deny.filter((n) => n !== 'run_code')
        const dispose = agent.ctx.tools.restrict({ deny: safeDeny })
        masks.set(agent.id, { kind: desired, signature, dispose: typeof dispose === 'function' ? dispose : () => {} })
      } catch {}
    }
    let syncingAll = false
    const syncAll = () => {
      // Re-entrancy guard: syncMask -> tools.restrict()/tools.getAll() can emit tools/change
      // synchronously, which used to re-enter this handler and recurse until the harness
      // event loop stopped answering (observed as a 2600+ frame stack).
      if (syncingAll) return
      syncingAll = true
      try {
        const list = ctx.agents && typeof ctx.agents.list === 'function' ? ctx.agents.list() : []
        for (const a of list || []) syncMask(a)
      } catch {} finally { syncingAll = false }
    }

    try { ctx.on('agent/created', ({ agent } = {}) => { if (agent && agent.id) { visibleCache.delete(agent.id); requestToolsCache.delete(agent.id) }; syncMask(agent); return undefined }, { global: true }) } catch {}
    try {
      ctx.on('agent/disposed', ({ agent } = {}) => {
        try {
          if (agent && masks.has(agent.id)) { masks.get(agent.id).dispose(); masks.delete(agent.id) }
          if (agent && agent.id) { visibleCache.delete(agent.id); requestToolsCache.delete(agent.id); rolePresenceWarned.delete(agent.id) }
        } catch {}
        return undefined
      }, { global: true })
    } catch {}
    try {
      ctx.on('session/event', (session, event) => {
        try {
          const a = ctx.agents && typeof ctx.agents.get === 'function' ? ctx.agents.get(session && session.id) : null
          if (event && event.type === 'request/header') {
            if (a) { refreshRequestTools(a, event.header); syncMask(a) }
          }
          if (event && event.type === 'agent-preset/selected') {
            if (a) { visibleCache.delete(a.id); requestToolsCache.delete(a.id); syncMask(a) }
          }
        } catch {}
        return undefined
      }, { global: true })
    } catch {}
    // tools/change can fire from inside DSH's own tools.getAll()/callRoot window. Running our
    // getAll synchronously there re-enters the root registry and makes the host throw
    // ToolCompositionError. Defer one tick so the host's callRoot has returned.
    let syncScheduled = false
    const scheduleSync = () => {
      if (syncScheduled) return
      syncScheduled = true
      const run = () => { syncScheduled = false; visibleCache.clear(); syncAll() }
      if (typeof setTimeout === 'function') setTimeout(run, 0)
      else run()
    }
    try { ctx.on('tools/change', () => { if (syncingAll) return undefined; scheduleSync(); return undefined }, { global: true }) } catch {}
    // Initial pass: remove/refresh any masks for already-live agents based on LIVE preset + role tools.
    visibleCache.clear()
    syncAll()

    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        for (const item of masks.values()) { try { item.dispose() } catch {} }
        masks.clear()
        visibleCache.clear()
        requestToolsCache.clear()
        rolePresenceWarned.clear()
      }, 'orchestrator-enforce: tool catalog masks')
    }
  }

  try { Object.defineProperty(ctx, INSTALLED_KEY, { value: true, configurable: true }) } catch {}
}

export function apply(ctx) {
  installOrchestratorGuard(ctx)
}

export default { name, apply }
