// Orchestrator guard and tool-catalog trimming for the `orchestrator` preset.
// Shipped inside this package; also installed from index.js on the host plane so it applies
// even when a profile statically declares `preset-orchestrator` with an older local enforce file.
//
// Permission model (aligned with the router-kit-t "light work inline, heavy work delegated" style):
// - Root keeps ordinary read/search/edit/shell tools so quick, context-sufficient, single-file work
//   never needs a full subagent spin-up.
// - Root is hard-denied generic/loop delegation and bypass tools: all delegation goes through the
//   synchronous role tools (subagent_plan / subagent_exec / subagent_verify).
// - Root and role workers get their tool catalogs trimmed by family via `tools.restrict()` so every
//   model request stops paying for unused MCP/office/media/CUA schemas (observed 100KB+ per request).

export const name = 'orchestrator-enforce'

// Root hard bans (pre-execute deny + catalog mask). Only generic/loop/bypass delegation remains banned;
// ordinary work tools (read/glob/grep/write/edit/apply_patch/pwsh/bash/read_image/web_*) stay allowed.
export const ROOT_HARD_DENY_TOOLS = Object.freeze([
  // generic delegation & loop amplifiers — bypass role model settings / cause unbounded rounds
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  'subagent_codex', 'subagent_claude_code',
  // subagent control tools — synchronous role tools replace polling/steering
  'wait_agent', 'list_agents', 'send_message', 'interrupt_agent',
  // autonomous goal loops
  'create_goal', 'update_goal', 'get_goal',
  // external delegation / MCP code-execution bypasses (root has native pwsh/read directly)
  'codebuddy_ask',
  'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch',
])

// Root catalog trimming by name prefix (dynamic, evaluated against the agent's visible tools).
// Heavy families root should delegate or never needs; workers keep their full work/skill/office sets.
export const ROOT_TRIM_PREFIXES = Object.freeze([
  'mcp__craftanything__',
  'mcp__context-mode__',
  'pptx_', 'pptd_', 'ppt_', 'office_',
  'cua',
  'rea', 'rea_', 'parallax_',
  'timeline_', 'session_',
  'terminal_', 'user_terminal_',
  'purge_',
  'install_local_workbench',
  'load_workspace_dependencies',
  'job_',
  'read_mcp_resource', 'list_mcp_resources', 'list_mcp_resource_templates',
])

// Generic suffix trim for media-generation tools (e.g. *_draw_image / *_draw_video) regardless of vendor prefix.
export const ROOT_TRIM_SUFFIX_PATTERN = /(?:^|_)(?:draw_image|draw_video)$/i

// Never trimmed from root even if a prefix above would match (safety net).
export const ROOT_PROTECTED_TOOLS = Object.freeze([
  'subagent_plan', 'subagent_exec', 'subagent_verify',
  'todo_write', 'ask_user_question',
  'read', 'write', 'edit', 'apply_patch', 'glob', 'grep',
  'pwsh', 'bash', 'read_image', 'read_image', 'web_search', 'web_fetch', 'skill',
  'memory_search', 'memory_write', 'memory_status',
])
const ROOT_PROTECTED_PREFIXES = Object.freeze(['mcp__codegraph__'])

const ROOT_HARD_DENY_SET = new Set(ROOT_HARD_DENY_TOOLS)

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

const INSTALLED_KEY = Symbol.for('dsh-role-subagents.orchestratorGuard.v2')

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

function isRootProtected(name) {
  if (ROOT_PROTECTED_TOOLS.includes(name)) return true
  for (const p of ROOT_PROTECTED_PREFIXES) if (name.startsWith(p)) return true
  return false
}

/** Build the concrete root deny list: always the hard denials, plus matching heavy-family names when enumerable. */
export function computeRootMask(visibleNames) {
  const deny = new Set(ROOT_HARD_DENY_TOOLS)
  for (const n of visibleNames || []) {
    if (!n || deny.has(n) || isRootProtected(n)) continue
    if (ROOT_TRIM_SUFFIX_PATTERN.test(n)) {
      deny.add(n)
      continue
    }
    for (const p of ROOT_TRIM_PREFIXES) {
      if (n === p || n.startsWith(p)) {
        deny.add(n)
        break
      }
    }
  }
  return [...deny]
}

export function computeWorkerMask(visibleNames) {
  // Deny list is static (does not depend on visibility); keep exact hard-deny names only.
  void visibleNames
  return [...WORKER_DENIED_TOOLS]
}

export function installOrchestratorGuard(ctx) {
  if (!ctx || typeof ctx !== 'object') return
  try {
    if (ctx[INSTALLED_KEY]) return
  } catch {}

  const denyReasonFor = (toolName, agent) => {
    if (isRootOrchestrator(agent) && ROOT_HARD_DENY_SET.has(toolName)) {
      return 'This dialog is the ROOT ORCHESTRATOR: tool "' + toolName + '" is disabled for it. ' +
        'Delegate every subtask through the synchronous role tools subagent_plan, subagent_exec or subagent_verify ' +
        '(they block until done and return the final report directly — never poll). ' +
        'Generic subagent/workflow/ralph, wait_agent, create_goal and codebuddy_ask are disabled; ' +
        'ordinary read/glob/grep/edit/write/pwsh tools remain available for light, single-file work.'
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
      if (!ROOT_HARD_DENY_SET.has(nameStr) && !WORKER_DENY_SET.has(nameStr)) return next()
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
        // Recompute only when the resulting set changed (tools/change fires often).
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
