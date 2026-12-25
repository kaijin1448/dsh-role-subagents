import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildOrchestratorPreset } from '../lib/orchestrator-preset.js'
import { ROLE_PRESETS } from '../lib/presets.js'
import * as enforceSelfRef from 'dsh-role-subagents/enforce-orchestrator'
import * as toolsSelfRef from 'dsh-role-subagents/tools'

// Package self-reference proves both subpath exports used in preset rows resolve inside this package.
assert.equal(enforceSelfRef.name, 'orchestrator-enforce')
assert.equal(typeof enforceSelfRef.apply, 'function')
assert.equal(toolsSelfRef.name, 'dsh-role-subagent-tools')
for (const rp of ROLE_PRESETS) assert.ok(rp.description.includes('「编排模式」'), rp.id + ' description references 编排模式')
assert.equal(typeof toolsSelfRef.apply, 'function')

function flattenRows(rows, out = []) {
  for (const r of rows || []) {
    if (!r || typeof r !== 'object') continue
    out.push(r)
    if (Array.isArray(r.config)) flattenRows(r.config, out)
    if (Array.isArray(r.plugins)) flattenRows(r.plugins, out)
  }
  return out
}

const p1 = buildOrchestratorPreset()
const p2 = buildOrchestratorPreset()
assert.equal(p1.id, 'orchestrator')
assert.equal(p1.name, '编排模式', 'bundled orchestrator display name is 编排模式')
assert.ok(p1.description && p1.description.length > 10)
p1.name = 'mutated'
assert.equal(p2.name, '编排模式', 'factory returns independent deep clone')

const rows = flattenRows(p2.plugins)
for (const r of rows) {
  assert.equal(typeof r.name, 'string')
  assert.ok(r.name.length > 0)
  assert.ok(!r.name.startsWith('.'), 'no relative module path: ' + r.name)
  assert.ok(!r.name.startsWith('file:'), 'no file:// URL: ' + r.name)
  assert.notEqual(r.id, 'role-subagent-tools', 'role tools attached dynamically by runtime bridge')
}
const rawJson = JSON.stringify(p2)
assert.equal(/[a-z]:\\{1,2}users\\{1,2}/i.test(rawJson), false, 'no Windows user path in preset def')
assert.equal(/\/(?:Users|home)\/[a-z0-9_-]+/i.test(rawJson), false, 'no POSIX user home path in preset def')

const enforceRow = rows.find((r) => r.id === 'orchestrator-enforce')
assert.equal(enforceRow.name, 'dsh-role-subagents/enforce-orchestrator')

const saRow = rows.find((r) => r.id === 'tool-subagent')
assert.ok(saRow, 'tool-subagent present in bundled orchestrator')
assert.equal(saRow.config.provider, 'spawn')
assert.equal(saRow.config.toolName, 'subagent')
assert.notEqual(saRow.config.modelSelection, true, 'ordinary subagent defaults to modelSelection:false (follows parent)')

// Every @deepseek-ai/* dependency must exist in a local DSH app node_modules when explicitly pointed at one.
const appModules = process.env.DSH_APP_NODE_MODULES || (process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA.replace(/\\/g, '/') + '/Programs/DSH Desktop/resources/app/node_modules' : '')
if (appModules && fs.existsSync(appModules)) {
  for (const r of rows) {
    if (!r.name.startsWith('@deepseek-ai/')) continue
    const pkgDir = r.name
    assert.ok(fs.existsSync(`${appModules}/${pkgDir}/package.json`), 'bundled preset references installed DSH package: ' + pkgDir)
  }
}

// Behavior test for enforce-orchestrator plugin (root light-work allowed, generic delegation/loops denied,
// dynamic heavy-family catalog trimming, worker denials, mask lifecycle)
{
  const handlers = new Map()
  const visible = [
    'read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'pwsh', 'bash', 'read_image', 'web_search',
    'todo_write', 'ask_user_question', 'skill', 'memory_search', 'memory_write', 'memory_status',
    'subagent_plan', 'subagent_exec', 'subagent_verify',
    'subagent', 'subagent_fork', 'workflow', 'ralph', 'wait_agent', 'list_agents', 'send_message', 'interrupt_agent', 'create_goal', 'update_goal', 'get_goal', 'codebuddy_ask',
    'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch', 'mcp__context-mode__ctx_resume',
    'mcp__craftanything__core_investigation_show', 'mcp__craftanything__list_toolsets',
    'tool_draw_image', 'tool_draw_video', 'cua', 'cua_run_code',
    'pptx_master_author', 'pptd_render', 'ppt_list_templates', 'office_template_write',
    'rea', 'rea_update', 'rea_doctor', 'parallax_review', 'timeline_tree', 'session_search', 'terminal_open', 'purge_status', 'job_output',
    'install_local_workbench', 'load_workspace_dependencies', 'read_mcp_resource', 'list_mcp_resources',
    'mcp__codegraph__codegraph_explore',
  ]
  const agentStore = {}
  const fakeCtx = {
    on(event, fn) { handlers.set(event, fn) },
    effect() {},
    tools: { getAll(agent) { return visible.map((name) => ({ name })) } },
    agents: { list: () => Object.values(agentStore), get: (id) => agentStore[id] },
  }
  enforceSelfRef.apply(fakeCtx)
  enforceSelfRef.apply(fakeCtx) // idempotent on same ctx
  const handler = handlers.get('tools/pre-execute')
  assert.equal(typeof handler, 'function')
  const nextOk = async () => ({ kind: 'next-ok' })
  const ag = (preset, depth) => ({ session: { header: { agentPreset: preset, delegationDepth: depth } } })

  // Root hard denials: generic delegation / loop / bypass tools — next() must never run (zero side effects)
  let nextCalls = 0
  const nextCount = async () => { nextCalls++; return { kind: 'next-ok' } }
  for (const bad of ['subagent', 'subagent_fork', 'subagent_codex', 'subagent_claude_code', 'workflow', 'ralph', 'wait_agent', 'list_agents', 'send_message', 'interrupt_agent', 'create_goal', 'update_goal', 'get_goal', 'codebuddy_ask', 'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch']) {
    const r = await handler({ name: bad, agent: ag('orchestrator', 0) }, nextCount)
    assert.equal(r.kind, 'deny', 'root denied: ' + bad)
  }
  assert.equal(nextCalls, 0, 'denied root calls never execute next()')

  // Root work tools + role tools + memory/ask/todo are allowed (router-kit-t "light work inline")
  for (const ok of ['read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'pwsh', 'bash', 'read_image', 'web_search', 'subagent_plan', 'subagent_exec', 'subagent_verify', 'todo_write', 'ask_user_question', 'memory_search', 'skill']) {
    assert.equal((await handler({ name: ok, agent: ag('orchestrator', 0) }, nextOk)).kind, 'next-ok', 'root allowed: ' + ok)
  }
  // Other presets untouched; depth-1 non-role workers keep work tools
  for (const ok of ['read', 'pwsh', 'subagent', 'workflow']) {
    assert.equal((await handler({ name: ok, agent: ag('standard', 0) }, nextOk)).kind, 'next-ok', 'standard preset unaffected: ' + ok)
  }
  assert.equal((await handler({ name: 'read', agent: ag('orchestrator', 1) }, nextOk)).kind, 'next-ok', 'depth-1 non-role child keeps work tools')

  // Role worker denials (host-layer tools included) — next() zero calls
  nextCalls = 0
  for (const bad of ['send_message', 'create_goal', 'update_goal', 'get_goal', 'wait_agent', 'list_agents', 'interrupt_agent', 'subagent', 'subagent_fork', 'workflow', 'ralph', 'mcp__context-mode__ctx_resume', 'ask_user_question', 'codebuddy_ask']) {
    const r = await handler({ name: bad, agent: ag('orch-exec', 1) }, nextCount)
    assert.equal(r.kind, 'deny', 'role worker denied: ' + bad)
  }
  assert.equal(nextCalls, 0, 'denied worker calls never execute next()')
  for (const ok of ['read', 'edit', 'pwsh', 'write', 'apply_patch']) {
    assert.equal((await handler({ name: ok, agent: ag('orch-exec', 1) }, nextOk)).kind, 'next-ok', 'role worker allowed: ' + ok)
  }

  // Dynamic tool-catalog masks via agent.ctx.tools.restrict on agent/created
  const restricted = []
  const created = handlers.get('agent/created')
  assert.equal(typeof created, 'function')
  const mkMaskedAgent = (id, preset, depth) => ({
    id,
    session: { header: { agentPreset: preset, delegationDepth: depth } },
    ctx: { tools: { restrict: (filter) => { restricted.push({ id, filter }); return () => {} } } },
  })
  agentStore['root-1'] = mkMaskedAgent('root-1', 'orchestrator', 0)
  await created({ agent: agentStore['root-1'] })
  assert.equal(restricted.length, 1)
  const rootDeny = restricted[0].filter.deny
  for (const hard of ['subagent', 'workflow', 'wait_agent', 'create_goal', 'codebuddy_ask', 'mcp__context-mode__ctx_execute']) {
    assert.ok(rootDeny.includes(hard), 'root mask includes hard deny: ' + hard)
  }
  for (const heavy of ['mcp__craftanything__core_investigation_show', 'tool_draw_image', 'cua_run_code', 'pptx_master_author', 'office_template_write', 'rea', 'timeline_tree', 'session_search', 'terminal_open', 'purge_status', 'job_output', 'read_mcp_resource']) {
    assert.ok(rootDeny.includes(heavy), 'root mask trims heavy family: ' + heavy)
  }
  for (const keep of ['read', 'write', 'edit', 'apply_patch', 'pwsh', 'glob', 'grep', 'subagent_plan', 'subagent_exec', 'subagent_verify', 'todo_write', 'ask_user_question', 'memory_search', 'mcp__codegraph__codegraph_explore']) {
    assert.equal(rootDeny.includes(keep), false, 'root mask must keep: ' + keep)
  }
  assert.equal(rootDeny.includes('run_code'), false, 'run_code never passed to tools.restrict (host throws on it)')
  assert.ok(rootDeny.length < visible.length - 10, 'root mask actually shrinks the catalog')

  agentStore['w-1'] = mkMaskedAgent('w-1', 'orch-verify', 1)
  await created({ agent: agentStore['w-1'] })
  const wMask = restricted.find((r) => r.id === 'w-1')
  for (const bad of ['send_message', 'mcp__context-mode__ctx_resume', 'ask_user_question', 'codebuddy_ask', 'ralph', 'workflow']) {
    assert.ok(wMask.filter.deny.includes(bad), 'worker mask includes: ' + bad)
  }
  assert.equal(wMask.filter.deny.includes('read'), false)

  agentStore['std-1'] = mkMaskedAgent('std-1', 'standard', 0)
  await created({ agent: agentStore['std-1'] })
  assert.equal(restricted.some((r) => r.id === 'std-1'), false, 'non-orchestrator standard agents not masked')

  // Preset switch disposes stale masks
  let disposed = 0
  const switchable = {
    id: 'sw-1',
    session: { header: { agentPreset: 'orchestrator', delegationDepth: 0 } },
    ctx: { tools: { restrict: () => () => { disposed++ } } },
  }
  agentStore['sw-1'] = switchable
  await created({ agent: switchable })
  switchable.session.header.agentPreset = 'standard'
  await handlers.get('session/event')({ id: 'sw-1' }, { type: 'agent-preset/selected' })
  assert.ok(disposed >= 1, 'preset switch disposes previous root mask')
}

console.log('orchestrator-bundle.test.mjs PASS')
