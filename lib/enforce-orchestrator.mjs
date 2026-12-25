// Orchestrator hard-enforcement and tool-catalog masks for the `orchestrator` preset.
// Shipped inside this package; also installed from index.js on the host plane so it applies
// even when a profile statically declares `preset-orchestrator` with an older local enforce file.

export const name = 'orchestrator-enforce'

// Root (agentPreset === 'orchestrator', delegationDepth === 0):
// - cannot do work tools itself, nor bypass that ban via MCP code execution / CUA / external ask tools;
// - cannot use generic subagent / fork / workflow / ralph (those inherit the root model route, e.g. a
//   flaky provider, and bypass role model settings) nor wait_agent polling loops nor goal-round loops.
// All delegation goes through the synchronous role tools (subagent_plan / subagent_exec / subagent_verify).
export const ROOT_DENIED_TOOLS = Object.freeze([
  'read', 'write', 'edit', 'apply_patch', 'glob', 'grep',
  'pwsh', 'bash', 'run_code',
  'web_search', 'web_fetch', 'read_image', 'modlens_read_image',
  'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch',
  'codebuddy_ask', 'cua', 'cua_run_code',
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  'subagent_codex', 'subagent_claude_code',
  'wait_agent', 'create_goal',
])

// Role workers (orch-plan / orch-exec / orch-verify): self-contained one-shot execution.
// They report in their final message (returned synchronously to the caller), never mid-run chatter.
export const WORKER_DENIED_TOOLS = Object.freeze([
  'send_message', 'create_goal', 'update_goal',
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  'mcp__context-mode__ctx_resume',
  // ask_user_question and codebuddy_ask are mounted on the host layer and leak into role workers
  // even without tool-ask-user in ROLE_PRESETS (verified in real session tool headers). Block them
  // so a synchronously awaited worker cannot stall on an interactive prompt or delegate externally.
  'ask_user_question', 'codebuddy_ask',
])

const ROOT_DENY_SET = new Set(ROOT_DENIED_TOOLS)
const WORKER_DENY_SET = new Set(WORKER_DENIED_TOOLS)
// tools.restrict() rejects `run_code` by name; pre-execute still hard-denies it.
const ROOT_MASK_TOOLS = Object.freeze(ROOT_DENIED_TOOLS.filter((t) => t !== 'run_code'))
const INSTALLED_KEY = Symbol.for('dsh-role-subagents.orchestratorGuard.v1')

function headerOf(agent) {
  try {
    return agent && agent.session && agent.session.header
  } catch {
    return undefined
  }
}

function isRootOrchestrator(agent) {
  const h = headerOf(agent)
  if (!h || h.agentPreset !== 'orchestrator') return false
  const depth = typeof h.delegationDepth === 'number' ? h.delegationDepth : 0
  return depth === 0
}

function isRoleWorker(agent) {
  const h = headerOf(agent)
  if (!h || typeof h.agentPreset !== 'string' || !h.agentPreset.startsWith('orch-')) return false
  const depth = typeof h.delegationDepth === 'number' ? h.delegationDepth : 1
  return depth >= 1
}

export function installOrchestratorGuard(ctx) {
  if (!ctx || typeof ctx !== 'object') return
  try {
    if (ctx[INSTALLED_KEY]) return
  } catch {}

  const denyReasonFor = (toolName, agent) => {
    if (isRootOrchestrator(agent) && ROOT_DENY_SET.has(toolName)) {
      return 'This dialog is the ROOT ORCHESTRATOR: tool "' + toolName + '" is disabled for it. ' +
        'Do NOT retry it or look for a shell/MCP bypass. Dispatch the work with subagent_plan, subagent_exec, or subagent_verify — ' +
        'those calls are synchronous and return the worker\'s final report directly when it finishes (never call wait_agent).'
    }
    if (isRoleWorker(agent) && WORKER_DENY_SET.has(toolName)) {
      return 'You are a delegated role worker: tool "' + toolName + '" is disabled for role workers. ' +
        'Do not message the parent mid-run, chase Timeline IDs, resume context-mode state, or spawn subagents. ' +
        'Complete the task directly and put your full self-contained result (or final report / verdict) in your one final assistant message.'
    }
    return null
  }

  if (typeof ctx.on === 'function') {
    ctx.on('tools/pre-execute', async (exec, next) => {
      const nameStr = exec && exec.name
      if (!ROOT_DENY_SET.has(nameStr) && !WORKER_DENY_SET.has(nameStr)) return next()
      const reason = denyReasonFor(nameStr, exec.agent)
      if (reason) return { kind: 'deny', reason }
      return next()
    })

    const masks = new Map()
    const syncMask = (agent) => {
      try {
        if (!agent || !agent.id || !agent.ctx || !agent.ctx.tools || typeof agent.ctx.tools.restrict !== 'function') return
        const root = isRootOrchestrator(agent)
        const worker = !root && isRoleWorker(agent)
        const desired = root ? 'root' : worker ? 'worker' : null
        const prev = masks.get(agent.id)
        if (!desired) {
          if (prev) { try { prev.dispose() } catch {} ; masks.delete(agent.id) }
          return
        }
        if (prev && prev.kind === desired) return
        if (prev) { try { prev.dispose() } catch {} }
        const dispose = agent.ctx.tools.restrict({ deny: root ? [...ROOT_MASK_TOOLS] : [...WORKER_DENIED_TOOLS] })
        masks.set(agent.id, { kind: desired, dispose: typeof dispose === 'function' ? dispose : () => {} })
      } catch {}
    }
    const syncAll = () => {
      try {
        const list = ctx.agents && typeof ctx.agents.list === 'function' ? ctx.agents.list() : []
        for (const a of list || []) syncMask(a)
      } catch {}
    }

    try { ctx.on('agent/created', ({ agent } = {}) => { syncMask(agent); return undefined }, { global: true }) } catch {}
    try {
      ctx.on('agent/disposed', ({ agent } = {}) => {
        try {
          if (agent && masks.has(agent.id)) { masks.get(agent.id).dispose(); masks.delete(agent.id) }
        } catch {}
        return undefined
      }, { global: true })
    } catch {}
    try {
      ctx.on('session/event', (session, event) => {
        if (event && event.type === 'agent-preset/selected') {
          const a = ctx.agents && typeof ctx.agents.get === 'function' ? ctx.agents.get(session && session.id) : null
          if (a) syncMask(a)
        }
        return undefined
      }, { global: true })
    } catch {}
    try { ctx.on('tools/change', () => { syncAll(); return undefined }, { global: true }) } catch {}
    syncAll()

    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => {
        for (const item of masks.values()) { try { item.dispose() } catch {} }
        masks.clear()
      }, 'orchestrator-enforce: tool catalog masks')
    }
  }

  try { Object.defineProperty(ctx, INSTALLED_KEY, { value: true, configurable: true }) } catch {}
}

export function apply(ctx) {
  installOrchestratorGuard(ctx)
}

export default { name, apply }
