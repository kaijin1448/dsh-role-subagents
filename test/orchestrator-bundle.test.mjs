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

// Behavior test for enforce-orchestrator plugin: strict root allowlist (zero work tools),
// deny-everything-else pre-execute guard, allowlist catalog mask, worker denials, lifecycle.
{
  const handlers = new Map()
  const ROOT_ALLOWED = ['subagent_plan', 'subagent_exec', 'subagent_verify', 'todo_write', 'ask_user_question', 'exit_plan_mode', 'get_goal', 'update_goal', 'memory_search', 'memory_write', 'memory_status', 'skill']
  const visible = [
    ...ROOT_ALLOWED,
    'read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'pwsh', 'bash', 'run_code', 'read_image', 'web_search', 'web_fetch', 'cua', 'cua_run_code',
    'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch', 'mcp__context-mode__ctx_resume',
    'subagent', 'subagent_fork', 'workflow', 'ralph', 'wait_agent', 'list_agents', 'send_message', 'interrupt_agent', 'create_goal', 'codebuddy_ask',
    'mcp__craftanything__core_investigation_show', 'mcp__craftanything__list_toolsets', 'tool_draw_image', 'tool_draw_video',
    'pptx_master_author', 'pptd_render', 'ppt_list_templates', 'office_template_write', 'rea', 'rea_update', 'rea_doctor', 'parallax_review',
    'timeline_tree', 'session_search', 'terminal_open', 'purge_status', 'job_output', 'install_local_workbench', 'load_workspace_dependencies',
    'read_mcp_resource', 'list_mcp_resources', 'mcp__codegraph__codegraph_explore',
  ]
  const agentStore = {}
  const fakeCtx = {
    on(event, fn) { handlers.set(event, fn) },
    effect() {},
    tools: { getAll() { return visible.map((name) => ({ name })) } },
    agents: { list: () => Object.values(agentStore), get: (id) => agentStore[id] },
  }
  enforceSelfRef.apply(fakeCtx)
  enforceSelfRef.apply(fakeCtx) // idempotent
  const handler = handlers.get('tools/pre-execute')
  assert.equal(typeof handler, 'function')
  const nextOk = async () => ({ kind: 'next-ok' })
  const ag = (preset, depth) => ({ session: { header: { agentPreset: preset, delegationDepth: depth } } })

  // Root: only the allowlist passes; EVERY work/bypass tool is denied before next() runs
  let nextCalls = 0
  const nextCount = async () => { nextCalls++; return { kind: 'next-ok' } }
  for (const ok of ROOT_ALLOWED) {
    assert.equal((await handler({ name: ok, agent: ag('orchestrator', 0) }, nextOk)).kind, 'next-ok', 'root allowed: ' + ok)
  }
  const rootDenied = ['read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'pwsh', 'bash', 'run_code', 'read_image', 'web_search', 'web_fetch', 'cua', 'cua_run_code',
    'mcp__context-mode__ctx_execute', 'mcp__context-mode__ctx_batch', 'subagent', 'subagent_fork', 'workflow', 'ralph', 'wait_agent', 'list_agents', 'send_message', 'interrupt_agent', 'create_goal', 'codebuddy_ask',
    'mcp__craftanything__core_investigation_show', 'pptx_master_author', 'office_template_write', 'timeline_tree', 'job_output', 'mcp__codegraph__codegraph_explore', 'some-future-mcp-tool']
  for (const bad of rootDenied) {
    assert.equal((await handler({ name: bad, agent: ag('orchestrator', 0) }, nextCount)).kind, 'deny', 'root denied: ' + bad)
  }
  assert.equal(nextCalls, 0, 'denied root calls never execute next()')

  // Other presets unaffected; depth-1 non-role orchestrator children keep work tools; role workers keep work tools too
  for (const ok of ['read', 'pwsh', 'subagent', 'workflow', 'mcp__context-mode__ctx_execute']) {
    assert.equal((await handler({ name: ok, agent: ag('standard', 0) }, nextOk)).kind, 'next-ok', 'standard preset unaffected: ' + ok)
  }
  assert.equal((await handler({ name: 'read', agent: ag('orchestrator', 1) }, nextOk)).kind, 'next-ok', 'depth-1 non-role child keeps work tools')

  // Role workers: host/control/loop tools denied, work tools allowed
  nextCalls = 0
  for (const bad of ['send_message', 'create_goal', 'update_goal', 'get_goal', 'wait_agent', 'list_agents', 'interrupt_agent', 'subagent', 'subagent_fork', 'subagent_codex', 'subagent_claude_code', 'workflow', 'ralph', 'mcp__context-mode__ctx_resume', 'ask_user_question', 'codebuddy_ask']) {
    assert.equal((await handler({ name: bad, agent: ag('orch-exec', 1) }, nextCount)).kind, 'deny', 'role worker denied: ' + bad)
  }
  assert.equal(nextCalls, 0, 'denied worker calls never execute next()')
  for (const ok of ['read', 'edit', 'pwsh', 'write', 'apply_patch', 'glob', 'grep', 'web_search', 'mcp__codegraph__codegraph_explore']) {
    assert.equal((await handler({ name: ok, agent: ag('orch-exec', 1) }, nextOk)).kind, 'next-ok', 'role worker allowed: ' + ok)
  }

  // Strict allowlist catalog mask: root deny = all non-allowed visible names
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
  for (const allowed of ROOT_ALLOWED) {
    assert.equal(rootDeny.includes(allowed), false, 'root mask must keep allowed tool: ' + allowed)
  }
  for (const forbidden of ['read', 'write', 'edit', 'pwsh', 'grep', 'web_search', 'cua_run_code', 'mcp__context-mode__ctx_execute', 'subagent', 'workflow', 'wait_agent', 'create_goal', 'codebuddy_ask', 'mcp__craftanything__core_investigation_show', 'pptx_master_author', 'office_template_write', 'timeline_tree', 'mcp__codegraph__codegraph_explore', 'tool_draw_image']) {
    assert.ok(rootDeny.includes(forbidden), 'root mask must deny/remove: ' + forbidden)
  }
  assert.equal(rootDeny.includes('run_code'), false, 'run_code never passed to tools.restrict (host throws on it); pre-execute still denies it')
  assert.ok(rootDeny.length >= visible.length - ROOT_ALLOWED.length, 'root mask removes all non-allowed visible tools')
  assert.equal(rootDeny.includes(ROOT_ALLOWED[0]), false)

  // Worker mask keeps work tools, hides host/control ones
  agentStore['w-1'] = mkMaskedAgent('w-1', 'orch-verify', 1)
  await created({ agent: agentStore['w-1'] })
  const wMask = restricted.find((r) => r.id === 'w-1')
  for (const bad of ['send_message', 'mcp__context-mode__ctx_resume', 'ask_user_question', 'codebuddy_ask', 'ralph', 'workflow', 'wait_agent']) {
    assert.ok(wMask.filter.deny.includes(bad), 'worker mask includes: ' + bad)
  }
  assert.equal(wMask.filter.deny.includes('read'), false)
  assert.equal(wMask.filter.deny.includes('pwsh'), false)

  agentStore['std-1'] = mkMaskedAgent('std-1', 'standard', 0)
  await created({ agent: agentStore['std-1'] })
  assert.equal(restricted.some((r) => r.id === 'std-1'), false, 'non-orchestrator standard agents not masked')

  // FAIL-OPEN: a session SWITCHED to another live preset (header still says orchestrator) must not be locked
  // by the orchestrator allowlist. This was a real bug: switching to `minimal` left header.agentPreset='orchestrator'
  // while the live composition had no role tools, and the strict allowlist removed every usable tool.
  {
    const minimalRestricted = []
    const minimalAgent = {
      id: 'min-1',
      session: { header: { agentPreset: 'orchestrator', delegationDepth: 0 } },
      ctx: {
        get: (svc) => (svc === 'agentPresets' ? { composedPreset: () => 'minimal' } : undefined),
        tools: {
          getAll: () => ['cua_run_code', 'memory_search', 'memory_status', 'memory_write'].map((name) => ({ name })),
          restrict: (f) => { minimalRestricted.push(f); return () => {} },
        },
      },
    }
    agentStore['min-1'] = minimalAgent
    await created({ agent: minimalAgent })
    const nextMin = async () => ({ kind: 'next-ok' })
    for (const tool of ['read', 'write', 'pwsh', 'cua_run_code', 'run_code']) {
      assert.equal((await handler({ name: tool, agent: minimalAgent }, nextMin)).kind, 'next-ok', 'live minimal preset must fail open for: ' + tool)
    }
    assert.equal(minimalRestricted.length, 0, 'no strict root mask applied in live minimal preset')
  }

  // FAIL-OPEN: live preset is orchestrator but role tools are missing -> do not leave the dialog with zero usable tools.
  {
    const noRoleRestricted = []
    const noRoleAgent = {
      id: 'norole-1',
      session: { header: { agentPreset: 'orchestrator', delegationDepth: 0 } },
      ctx: {
        get: (svc) => (svc === 'agentPresets' ? { composedPreset: () => 'orchestrator' } : undefined),
        tools: {
          getAll: () => ['read', 'pwsh', 'write', 'memory_search', 'cua_run_code'].map((name) => ({ name })),
          restrict: (f) => { noRoleRestricted.push(f); return () => {} },
        },
      },
    }
    agentStore['norole-1'] = noRoleAgent
    await created({ agent: noRoleAgent })
    const nextNoRole = async () => ({ kind: 'next-ok' })
    for (const tool of ['read', 'write', 'pwsh', 'run_code', 'cua_run_code']) {
      assert.equal((await handler({ name: tool, agent: noRoleAgent }, nextNoRole)).kind, 'next-ok', 'missing role tools must fail open for: ' + tool)
    }
    assert.equal(noRoleRestricted.length, 0, 'no allowlist mask when role tools are missing')
  }

  // LIVE preset switch: orchestrator -> minimal must dispose the strict mask, and switching back re-applies it.
  {
    let livePreset = 'orchestrator'
    let disposedLive = 0
    let appliedLive = 0
    const liveAgent = {
      id: 'live-sw-1',
      session: { header: { agentPreset: 'orchestrator', delegationDepth: 0 } },
      ctx: {
        get: (svc) => (svc === 'agentPresets' ? { composedPreset: () => livePreset } : undefined),
        tools: {
          getAll: () => [...ROOT_ALLOWED, 'read', 'write', 'pwsh', 'cua_run_code'].map((name) => ({ name })),
          restrict: () => { appliedLive++; return () => { disposedLive++ } },
        },
      },
    }
    agentStore['live-sw-1'] = liveAgent
    await created({ agent: liveAgent })
    assert.ok(appliedLive >= 1, 'orchestrator with role tools applies strict mask')
    livePreset = 'minimal'
    await handlers.get('session/event')({ id: 'live-sw-1' }, { type: 'agent-preset/selected' })
    assert.ok(disposedLive >= 1, 'switching to a non-orchestrator live preset disposes the strict mask')
    assert.equal((await handler({ name: 'read', agent: liveAgent }, async () => ({ kind: 'next-ok' }))).kind, 'next-ok', 'after switch, read is allowed again')
    livePreset = 'orchestrator'
    await handlers.get('session/event')({ id: 'live-sw-1' }, { type: 'agent-preset/selected' })
    assert.ok(appliedLive >= 2, 'switching back to orchestrator re-applies the strict mask')
  }

  // Preset switch disposes stale root masks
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
