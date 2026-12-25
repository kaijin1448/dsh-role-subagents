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

// Behavior test for enforce-orchestrator plugin
{
  let handler = null
  enforceSelfRef.apply({ on(event, fn) { assert.equal(event, 'tools/pre-execute'); handler = fn } })
  assert.equal(typeof handler, 'function')
  const nextOk = async () => ({ kind: 'next-ok' })
  const agent = (preset, depth) => ({ session: { header: { agentPreset: preset, delegationDepth: depth } } })

  assert.equal((await handler({ name: 'read', agent: agent('orchestrator', 0) }, nextOk)).kind, 'deny')
  assert.equal((await handler({ name: 'pwsh', agent: agent('orchestrator', 0) }, nextOk)).kind, 'deny')
  assert.equal((await handler({ name: 'subagent_plan', agent: agent('orchestrator', 0) }, nextOk)).kind, 'next-ok')
  assert.equal((await handler({ name: 'read', agent: agent('orchestrator', 1) }, nextOk)).kind, 'next-ok')
  assert.equal((await handler({ name: 'read', agent: agent('standard', 0) }, nextOk)).kind, 'next-ok')
}

console.log('orchestrator-bundle.test.mjs PASS')
