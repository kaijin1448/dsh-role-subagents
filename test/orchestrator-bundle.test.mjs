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

// Behavior test for enforce-orchestrator plugin (pre-execute guard + tool catalog masks)
{
  const handlers = new Map()
  const fakeCtx = {
    on(event, fn) { handlers.set(event, fn) },
    effect() {},
    agents: { list: () => [] },
  }
  enforceSelfRef.apply(fakeCtx)
  // idempotent on the same ctx
  enforceSelfRef.apply(fakeCtx)
  assert.equal(typeof handlers.get('tools/pre-execute'), 'function')
  const handler = handlers.get('tools/pre-execute')
  const nextOk = async () => ({ kind: 'next-ok' })
  const agent = (preset, depth) => ({ session: { header: { agentPreset: preset, delegationDepth: depth } } })

  for (const bad of ['read', 'pwsh', 'mcp__context-mode__ctx_execute', 'codebuddy_ask', 'subagent', 'subagent_fork', 'workflow', 'ralph', 'wait_agent', 'create_goal', 'apply_patch']) {
    assert.equal((await handler({ name: bad, agent: agent('orchestrator', 0) }, nextOk)).kind, 'deny', 'root denied: ' + bad)
  }
  for (const ok of ['subagent_plan', 'subagent_exec', 'subagent_verify', 'todo_write', 'ask_user_question']) {
    assert.equal((await handler({ name: ok, agent: agent('orchestrator', 0) }, nextOk)).kind, 'next-ok', 'root allowed: ' + ok)
  }
  assert.equal((await handler({ name: 'read', agent: agent('orchestrator', 1) }, nextOk)).kind, 'next-ok', 'depth 1 keeps work tools')
  assert.equal((await handler({ name: 'read', agent: agent('standard', 0) }, nextOk)).kind, 'next-ok', 'other presets untouched')

  for (const bad of ['send_message', 'create_goal', 'subagent', 'workflow', 'mcp__context-mode__ctx_resume', 'ask_user_question', 'codebuddy_ask']) {
    assert.equal((await handler({ name: bad, agent: agent('orch-exec', 1) }, nextOk)).kind, 'deny', 'role worker denied: ' + bad)
  }
  for (const ok of ['read', 'edit', 'pwsh']) {
    assert.equal((await handler({ name: ok, agent: agent('orch-exec', 1) }, nextOk)).kind, 'next-ok', 'role worker allowed: ' + ok)
  }

  // Tool catalog masks via agent.ctx.tools.restrict on agent/created (schema tokens saved from turn 1)
  const restricted = []
  const created = handlers.get('agent/created')
  assert.equal(typeof created, 'function')
  const mkMaskedAgent = (id, preset, depth) => ({
    id,
    session: { header: { agentPreset: preset, delegationDepth: depth } },
    ctx: { tools: { restrict: (filter) => { restricted.push({ id, filter }); return () => {} } } },
  })
  await created({ agent: mkMaskedAgent('root-1', 'orchestrator', 0) })
  assert.equal(restricted.length, 1)
  assert.ok(restricted[0].filter.deny.includes('read') && restricted[0].filter.deny.includes('subagent') && restricted[0].filter.deny.includes('mcp__context-mode__ctx_execute'))
  assert.equal(restricted[0].filter.deny.includes('run_code'), false, 'run_code never passed to tools.restrict (host throws on it)')

  await created({ agent: mkMaskedAgent('w-1', 'orch-verify', 1) })
  const wMask = restricted.find((r) => r.id === 'w-1')
  assert.ok(wMask.filter.deny.includes('send_message') && wMask.filter.deny.includes('mcp__context-mode__ctx_resume') && wMask.filter.deny.includes('ask_user_question'))
  assert.equal(wMask.filter.deny.includes('read'), false)

  await created({ agent: mkMaskedAgent('std-1', 'standard', 0) })
  assert.equal(restricted.some((r) => r.id === 'std-1'), false, 'non-orchestrator standard agents not masked')
}

console.log('orchestrator-bundle.test.mjs PASS')
