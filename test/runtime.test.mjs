import assert from 'node:assert/strict'
import { createRuntimeBridge, ROLE_TOOLS_ENTRY_ID } from '../lib/runtime.js'
import { ROLE_PRESETS } from '../lib/presets.js'
import { buildOrchestratorPreset } from '../lib/orchestrator-preset.js'

assert.deepEqual(ROLE_PRESETS.map((p) => p.id), ['orch-plan', 'orch-exec', 'orch-verify'])
for (const p of ROLE_PRESETS) assert.ok(Array.isArray(p.plugins) && p.plugins.length > 0)

function makeTree(initial = []) {
  const list = initial.map((options) => ({ options }))
  return {
    list,
    *entries() { for (const e of list) yield e },
    async create(options) { list.push({ options }) },
    resolve(id) { const found = list.find((e) => e.options.id === id); if (!found) throw new Error('missing'); return found },
    remove(id) { const i = list.findIndex((e) => e.options.id === id); if (i >= 0) list.splice(i, 1) },
  }
}

function makeRegistry(initial = {}, opts = {}) {
  const map = new Map()
  for (const [id, value] of Object.entries(initial)) map.set(id, value)
  return {
    definitions: map,
    registeredIds: [],
    async register(def) {
      if (map.has(def.id)) throw new Error('Duplicate agent preset: ' + def.id)
      this.registeredIds.push(def.id)
      const rec = opts.bareGeneration
        ? { config: def }
        : { config: def, ready: Promise.resolve(), generation: { mount: { tree: makeTree(opts.treeInitial || []) } } }
      map.set(def.id, rec)
      return async () => { map.delete(def.id) }
    },
  }
}

function asLiveRecord(tree) {
  return { ready: Promise.resolve(), generation: { mount: { tree } } }
}

const noopLogger = { info() {}, warn() {} }

// 1. Existing external orchestrator without role tools: attaches tools, registers role presets, cleans up owned ones
{
  const tree = makeTree([{ id: 'core-tool', name: 'core' }])
  const reg = makeRegistry({ orchestrator: asLiveRecord(tree) })
  const bridge = createRuntimeBridge({ logger: noopLogger }, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  const r1 = await bridge.syncOnce()
  assert.deepEqual(r1, { ok: true, attached: 'created' })
  for (const id of ['orch-plan', 'orch-exec', 'orch-verify']) assert.ok(reg.definitions.has(id), id)
  assert.equal(reg.definitions.has('orch-reverse'), false, 'bridge no longer registers orch-reverse')
  assert.equal(tree.list.filter((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).length, 1)
  assert.equal(tree.list.find((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).options.name, 'dsh-role-subagents/tools')
  assert.equal(tree.list.find((e) => e.options.id === ROLE_TOOLS_ENTRY_ID).options.config.dataDir, 'X:/tmp/rs')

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
  const reg = makeRegistry({ orchestrator: asLiveRecord(tree) })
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

// 3. Missing orchestrator with bundledOrchestrator: false -> graceful no-throw + warning logged once
{
  const warnings = []
  const reg = makeRegistry({})
  const bridge = createRuntimeBridge({ logger: { info() {}, warn: (m) => warnings.push(m) } }, { dataDir: 'X:/tmp/rs', registryGetter: () => reg, bundledOrchestrator: false })
  const r1 = await bridge.syncOnce()
  assert.equal(r1.ok, false)
  assert.equal(r1.reason, 'no-orchestrator')
  await bridge.syncOnce()
  assert.equal(warnings.length, 1, 'warning deduplicated across polls')
  await bridge.stop()
}

// 4. Roster filter hides role presets from list() but keeps definitions; restores on stop
{
  const tree = makeTree([])
  const reg = makeRegistry({ orchestrator: asLiveRecord(tree) })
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
  const reg = makeRegistry({ orchestrator: asLiveRecord(tree) })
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

// 6. Bare host (no orchestrator, no role presets): self-contained bundle registers orchestrator + roles, tools, hidden roster
{
  const reg = makeRegistry({})
  reg.list = async function () { return [...reg.definitions.values()].map((r) => ({ id: r.config.id })) }
  const bridge = createRuntimeBridge({ logger: noopLogger }, { dataDir: 'X:/data/roles', registryGetter: () => reg })
  const r = await bridge.syncOnce()
  assert.deepEqual(r, { ok: true, attached: 'created' })
  assert.ok(reg.definitions.has('orchestrator'), 'bundled orchestrator auto-registered')
  assert.equal(reg.definitions.get('orchestrator').config.name, '编排模式')
  for (const id of ['orch-plan', 'orch-exec', 'orch-verify']) assert.ok(reg.definitions.has(id), id + ' auto-registered')
  const tree = reg.definitions.get('orchestrator').generation.mount.tree
  const toolsEntries = tree.list.filter((e) => e.options.id === ROLE_TOOLS_ENTRY_ID)
  assert.equal(toolsEntries.length, 1)
  assert.equal(toolsEntries[0].options.config.dataDir, 'X:/data/roles')
  const roster = (await reg.list()).map((x) => x.id)
  assert.ok(roster.includes('orchestrator'), 'orchestrator visible in dropdown')
  for (const id of ['orch-plan', 'orch-exec', 'orch-verify']) assert.equal(roster.includes(id), false, id + ' hidden from dropdown')

  await bridge.stop()
  assert.equal(reg.definitions.size, 0, 'stop() removes all bridge-owned presets cleanly on bare host')
}

// 7. External wrapper unloads underneath bridge: bridge re-attaches its own wrapper so presets stay hidden
{
  const tree = makeTree([{ id: ROLE_TOOLS_ENTRY_ID, name: 'dsh-role-subagents/tools' }])
  const reg = makeRegistry({ orchestrator: asLiveRecord(tree) })
  const origList = async function () { return [...reg.definitions.keys()].map((id) => ({ id })) }
  reg.list = origList
  reg.definitions.set('orch-plan', { config: { id: 'orch-plan', external: true } })

  // Simulate external wrapper installing (using the plugin's own bridge temporarily as stand-in, or manual shape)
  const externalIds = new Set(['orch-plan'])
  const extFiltered = async function (...args) { const rows = await origList.apply(this, args); return rows.filter(r => !externalIds.has(r.id)) }
  const KEY = Symbol.for('dsh.hide-internal-orch-presets')
  Object.defineProperty(reg, KEY, { value: { originalList: origList, ids: externalIds, list: extFiltered, count: 1 }, configurable: true })
  reg.list = extFiltered

  const bridge = createRuntimeBridge({ logger: noopLogger }, { dataDir: 'X:/tmp/rs', registryGetter: () => reg })
  await bridge.syncOnce()
  // Now external wrapper unloads and deletes reg.list + symbol (exactly like hide-internal-orch-presets.mjs does)
  try { delete reg.list } catch {}
  if (typeof reg.list !== 'function') reg.list = origList // simulate prototype fallback on plain-object fake
  try { delete reg[KEY] } catch {}
  await bridge.syncOnce() // next tick should detect wrapper gone and re-install

  let visible = (await reg.list()).map((r) => r.id)
  assert.equal(visible.includes('orch-plan'), false, 'bridge re-attaches after external wrapper unloads')
  await bridge.stop()
  visible = (await reg.list()).map((r) => r.id)
  assert.ok(visible.includes('orchestrator'), 'orchestrator visible after stop')
}

console.log('runtime.test.mjs PASS')
