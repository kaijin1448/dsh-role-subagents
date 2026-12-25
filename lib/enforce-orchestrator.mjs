// Orchestrator hard-enforcement for the `orchestrator` (分解委派) preset.
// Shipped inside this package so the bundled orchestrator preset is self-contained on a fresh host.
export const name = 'orchestrator-enforce'

export function apply(ctx) {
  // Root orchestrator dialogs (delegationDepth === 0) must dispatch work instead of doing it inline.
  // Workers at depth >= 1 and all other presets keep their full tool set.
  const DENIED = [
    'read', 'write', 'edit', 'glob', 'grep',
    'pwsh', 'bash', 'run_code',
    'web_search', 'web_fetch', 'read_image', 'modlens_read_image',
  ]
  const denySet = new Set(DENIED)

  function headerOf(agent) {
    try {
      return agent && agent.session && agent.session.header
    } catch {
      return undefined
    }
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    if (!denySet.has(exec.name)) return next()
    const h = headerOf(exec.agent)
    if (!h) return next()
    const isOrchestrator = h.agentPreset === 'orchestrator'
    const depth = typeof h.delegationDepth === 'number' ? h.delegationDepth : 0
    if (isOrchestrator && depth === 0) {
      return {
        kind: 'deny',
        reason:
          'This dialog is the ORCHESTRATOR: it may not call "' + exec.name +
          '" itself. Decompose the task and dispatch this subtask to a fresh worker ' +
          'via subagent/subagent_fork/workflow, then read only its summarized result.',
      }
    }
    return next()
  })
}

export default { name, apply }
