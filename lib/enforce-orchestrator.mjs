// Orchestrator guard and tool-catalog mask for the `orchestrator` preset.
// Shipped inside this package; also installed from index.js on the host plane so it applies
// even when a profile statically declares `preset-orchestrator` with an older local enforce file.
//
// Permission model (STRUCTURAL delegation — verified against real sessions):
// - Root is hard-denied every work tool and every non-role tool. It may only call the three
//   synchronous role tools (subagent_plan / subagent_exec / subagent_verify) plus a tiny set of
//   meta tools (todo_write, ask_user_question, exit_plan_mode, get_goal/update_goal, memory_*, skill).
//   Earlier "light work inline" permissions let flash-class root models do 300-570 tool calls inline
//   and never call a worker — so work tools are structurally removed again, not just discouraged.
// - Role workers (orch-plan / orch-exec / orch-verify) keep their full work/skill/Office/REA toolset
//   but are denied messaging/interactive/external-delegation/loop tools that leak from the host layer.
// - Root catalog is masked by strict allowlist via `tools.restrict({ deny })` using the host's
//   visible tool list (`getAll(agent)`), so new plugins cannot sneak heavy schemas back into root.

export const name = 'orchestrator-enforce'

// The ONLY inherited tools the root orchestrator dialog may call. Everything else is denied by the
// pre-execute guard and hidden from its catalog.
export const ROOT_ALLOWED_TOOLS = Object.freeze([
  'subagent_plan', 'subagent_exec', 'subagent_verify',
  'todo_write', 'ask_user_question', 'exit_plan_mode',
  'get_goal', 'update_goal',
  'memory_search', 'memory_write', 'memory_status',
  'skill',
])
const ROOT_ALLOWED_SET = new Set(ROOT_ALLOWED_TOOLS)

// Extra concrete names always included in the root catalog mask (even before/without enumeration)
// so known work/bypass tools never leak back into the root's tool list.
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
// They report in their final message (returned synchronously to the caller), never mid-run chatter or
// external delegation. ask_user_question and codebuddy_ask are host-layer tools, so hiding them from
// ROLE_PRESETS alone is not enough — they must also be denied/masked here.
export const WORKER_DENIED_TOOLS = Object.freeze([
  'send_message', 'create_goal', 'update_goal', 'get_goal',
  'wait_agent', 'list_agents', 'interrupt_agent',
  'subagent', 'subagent_fork', 'subagent_codex', 'subagent_claude_code',
  'workflow', 'ralph',
  'mcp__context-mode__ctx_resume',
  'ask_user_question', 'codebuddy_ask',
])
const WORKER_DENY_SET = new Set(WORKER_DENIED_TOOLS)

const INSTALLED_KEY = Symbol.for('dsh-role-subagents.orchestratorGuard.v3')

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

function isRootOrchestrator(agent) {
  const h = headerOf(agent)
  if (!h || h.agentPreset !== 'orchestrator') return false
  return depthOf(h) === 0
}

function isRoleWorker(agent) {
  const h = headerOf(agent)
  if (!h || typeof h.agentPreset !== 'string' || !h.agentPreset.startsWith('orch-')) return false
  return depthOf(h) >= 1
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

  const denyReasonFor = (toolName, agent) => {
    if (isRootOrchestrator(agent)) {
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
    // Root: allowlist check for EVERY tool call (work tools, bypasses and any future tool leak are denied).
    // Workers: explicit deny list (work tools remain allowed).
    ctx.on('tools/pre-execute', async (exec, next) => {
      const nameStr = exec && exec.name
      if (!nameStr) return next()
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
        const visible = visibleToolNames(ctx, agent)
        const deny = root ? computeRootMask(visible) : computeWorkerMask(visible)
        const signature = deny.join('\n')
        if (prev && prev.kind === desired && prev.signature === signature) return
        if (prev) { try { prev.dispose() } catch {} }
        // Remove names that this host's tools.restrict() may reject (run_code is reserved there; pre-execute still denies it if ever added).
        const safeDeny = deny.filter((n) => n !== 'run_code')
        const dispose = agent.ctx.tools.restrict({ deny: safeDeny })
        masks.set(agent.id, { kind: desired, signature, dispose: typeof dispose === 'function' ? dispose : () => {} })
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
