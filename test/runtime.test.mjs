import assert from 'node:assert/strict'
import { createRuntimeBridge, ROLE_TOOLS_ENTRY_ID } from '../lib/runtime.js'
import { ROLE_PRESETS } from '../lib/presets.js'

assert.deepEqual(ROLE_PRESETS.map((p) => p.id), ['orch-plan', 'orch-exec', 'orch-verify'])
for (const p of ROLE_PRESETS) assert.ok(Array.isArray(p.plugins) && p.plugins.length > 0)

function makeTree(initial = []) {
  const list = initial.map((options) => ({ options }))
  return {
    list,
    *entries() { for (const e of list) yield e },
    async create(options) { list.push({ options }) }
    ,resolve(id) { const found = list.find((e) => e.options.id === id); if (!found) throw new Error('missing'); return found }
    ,remove(id) { const i = list.findIndex((e) => e.options.id === id); if (i >= 0) list.splice(i, 1) }
  }
}

function makeRegistry(initial = {}) {
  const map = new Map()
  for (const [id, value] of Object.entries(initial)) map.set(id, value)
  return {
    definitions: map,
    async register(def) {
      if (map.has(def.id)) throw new Error('Duplicate agent preset: ' + def.id)
      const rec = { config: def }
      map.set(def.id, rec)
      return async () => { map.delete(def.id) }
    },
  }
}

const noopLogger = { info() {}, warn() {} }

// 1. Standalone install: registers presets and creates role tools in orchestrator tree
{
  const tree = makeTree([{ id: 'core-tool', name: 'core' }])
  const reg = makeRegistry({ orchestrator: { ready: Promise.resolve(), generation: { mount: { tree } } } })
  const bridge = createRuntimeBridge({ logger: noopLogger }, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  const r1 = await bridge.syncOnce()
  assert.deepEqual(r1, { ok: true, attached: 'created' })
  assert.ok(reg.definitions.has('orch-plan') && reg.definitions.has('orch-exec') && reg.definitions.has('orch-verify'))
  assert.equal(tree.list.filter((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).length, 1)
  assert.match(tree.list.find((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).options.name, /^file:/)

  // idempotent second pass
  const r2 = await bridge.syncOnce()
  assert.deepEqual(r2, { ok: true, attached: 'existing' })
  assert.equal(tree.list.filter((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).length, 1)

  await bridge.stop()
  assert.equal(tree.list.some((e) => e.options.id === ROLE_TOOLS_ENTRY_ID), false)
  assert.equal(reg.definitions.has('orch-plan'), false)
  assert.equal(reg.definitions.has('orchestrator'), true)
}

// 2. Pre-existing manual profile rows: never duplicated, never removed on stop
{
  const tree = makeTree([{ id: ROLE_TOOLS_ENTRY_ID, name: 'dsh-role-subagents/tools' }])
  const reg = makeRegistry({ orchestrator: { ready: Promise.resolve(), generation: { mount: { tree } } } })
  reg.definitions.set('orch-plan', { config: { id: 'orch-plan', external: true } })
  const bridge = createRuntimeBridge({ logger: noopLogger }, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  const r = await bridge.syncOnce()
  assert.deepEqual(r, { ok: true, attached: 'existing' })
  assert.equal(tree.list.filter((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).length, 1)
  assert.equal(reg.definitions.get('orch-plan').config.external, true)
  await bridge.stop()
  assert.equal(tree.list.some((e) => e.options.id === ROLE_TOOLS_ENTRY_ID), true)
  assert.equal(reg.definitions.has('orch-plan'), true)
}

// 3. Missing orchestrator preset: graceful no-throw
{
  const reg = makeRegistry({})
  const bridge = createRuntimeBridge({ logger: noopLogger }, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  const r = await bridge.syncOnce()
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'no-orchestrator')
  await bridge.stop()
}


// 4. Roster filter hides role presets from list() but keeps definitions; restores on stop (no external wrapper)
{
  const tree = makeTree([])
  const reg = makeRegistry({ orchestrator: { ready: Promise.resolve(), generation: { mount: { tree } } } })
  reg.list = async function () { return [...reg.definitions.keys()].map((id) => ({ id })) }
  const regRef = reg
  const ctxWithReg = { logger: noopLogger, get(name) { return name === 'agentPresets' ? regRef : undefined } }
  const bridge = createRuntimeBridge(ctxWithReg, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  await bridge.syncOnce()
  const visible = (await reg.list()).map((r) => r.id)
  assert.ok(visible.includes('orchestrator'))
  assert.equal(visible.includes('orch-plan'), false)
  assert.equal(visible.includes('orch-exec'), false)
  assert.equal(visible.includes('orch-verify'), false)
  assert.ok(reg.definitions.has('orch-plan'))
  await bridge.stop()
  const restored = (await reg.list()).map((r) => r.id)
  assert.deepEqual(restored, ['orchestrator'])
}

// 5. Coexists with pre-existing external roster filter without un-hiding its ids on stop
{
  const tree = makeTree([{ id: ROLE_TOOLS_ENTRY_ID, name: 'dsh-role-subagents/tools' }])
  const reg = makeRegistry({ orchestrator: { ready: Promise.resolve(), generation: { mount: { tree } } } })
  const externalIds = new Set(['orch-plan'])
  const origList = async function () { return [...reg.definitions.keys()].map((id) => ({ id })) }
  reg.list = async () => (await origList()).filter((r) => !externalIds.has(r.id))
  const KEY = Symbol.for('dsh.hide-internal-orch-presets')
  reg[KEY] = { originalList: origList, ids: externalIds, filteredList: reg.list }
  reg.definitions.set('orch-plan', { config: { id: 'orch-plan', external: true } })
  const ctxWithReg = { logger: noopLogger, get(name) { return name === 'agentPresets' ? reg : undefined } }
  const bridge = createRuntimeBridge(ctxWithReg, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  await bridge.syncOnce()
  await bridge.stop()
  assert.equal(externalIds.has('orch-plan'), true)
}

console.log('runtime.test.mjs PASS')
