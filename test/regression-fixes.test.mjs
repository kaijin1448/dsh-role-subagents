import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply as installGuard } from '../lib/enforce-orchestrator.mjs'
import { buildOrchestratorPreset } from '../lib/orchestrator-preset.js'
import { isTransientRoleError, makeTool, parseWorkerReceipt } from '../lib/tools.js'
import { createStore, ROLE_DEFS } from '../lib/store.js'

function tempStore(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-role-regression-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return createStore({ file: path.join(dir, 'roles.json') })
}

function parentAgent() {
  return {
    model: { current: () => ({ provider: 'p', model: 'm', reasoningEffort: 'xhigh' }) },
    session: { header: { delegationDepth: 0 } },
  }
}

function completed(text) {
  return { stopReason: 'completed', output: [{ type: 'text', text }] }
}

test('root guard trusts the actual request/header tools and unlocks when role tools are absent', async () => {
  const handlers = new Map()
  const visible = ['subagent_plan', 'subagent_exec', 'subagent_verify', 'cua_run_code', 'read', 'memory_search']
  const restrictions = []
  let disposed = 0
  const ctx = {
    on(event, fn) { handlers.set(event, fn) },
    effect() {},
    tools: { getAll: () => visible.map((name) => ({ name })) },
    agents: { list: () => [] },
  }
  installGuard(ctx)
  const session = { header: { agentPreset: 'orchestrator', delegationDepth: 0 } }
  const agent = {
    id: 'root-actual-tools',
    session,
    ctx: {
      get: (service) => service === 'agentPresets' ? { composedPreset: () => 'orchestrator' } : undefined,
      tools: {
        getAll: () => visible.map((name) => ({ name })),
        restrict(filter) { restrictions.push(filter); return () => { disposed++ } },
      },
    },
  }
  ctx.agents.get = () => agent
  await handlers.get('agent/created')({ agent })
  assert.equal(restrictions.length, 1, 'registry catalog provisionally enables the root mask')

  // AgentLoop.buildRequest() writes this event before streaming. header.tools is the
  // model-facing request surface, which can differ from the earlier registry snapshot.
  await handlers.get('session/event')(session, {
    type: 'request/header',
    header: { tools: [{ name: 'cua_run_code' }, { name: 'memory_search' }] },
  })
  const result = await handlers.get('tools/pre-execute')(
    { name: 'cua_run_code', agent },
    async () => ({ kind: 'next-ok' }),
  )
  assert.equal(result.kind, 'next-ok', 'work tool remains callable when the model cannot dispatch roles')
  assert.ok(disposed >= 1, 'stale strict mask is disposed after the real request header arrives')
})

test('empty, malformed and incomplete worker receipts are business failures', () => {
  assert.equal(parseWorkerReceipt('', 'exec').kind, 'error')
  assert.equal(parseWorkerReceipt('', 'verify').kind, 'error')
  assert.equal(parseWorkerReceipt('STATUS: ready\nWHAT: no FILES receipt', 'exec').kind, 'error')
  assert.equal(parseWorkerReceipt('STATUS: unexpected\nFILES: none', 'exec').kind, 'error')
  assert.equal(parseWorkerReceipt('STATUS: ready\nFILES: none', 'exec').kind, 'completed')
  assert.equal(parseWorkerReceipt('VERDICT: PASS', 'verify').kind, 'completed')
})

test('an empty child report is not presented as a successful execution', async (t) => {
  const ctx = {
    logger: { warn() {} },
    subagents: {
      async startActivation() {
        return { name: 'empty', result: Promise.resolve({ stopReason: 'completed', output: [] }), async dispose() {} }
      },
    },
  }
  const tool = makeTool(ctx, tempStore(t), 'exec', ROLE_DEFS.exec)
  const result = await tool.execute({ description: 'empty', prompt: 'return nothing' }, { agent: parentAgent() })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /报告未完成|缺少|回执/i)
})

test('default reasoning effort explicitly clears the inherited parent effort', async (t) => {
  let spec
  const ctx = {
    logger: { warn() {} },
    subagents: {
      async startActivation(input) {
        spec = input
        return { name: 'effort', result: Promise.resolve(completed('STATUS: ready\nFILES: none')), async dispose() {} }
      },
    },
  }
  const tool = makeTool(ctx, tempStore(t), 'exec', ROLE_DEFS.exec)
  await tool.execute({ description: 'effort', prompt: 'probe' }, { agent: parentAgent() })
  assert.equal(spec.agentOptions.provider, 'p')
  assert.equal(spec.agentOptions.model, 'm')
  assert.ok(Object.hasOwn(spec.agentOptions, 'reasoningEffort'), 'explicit undefined masks parent options during host merge')
  assert.equal(spec.agentOptions.reasoningEffort, undefined)
})

test('authentication failures are not retried as transient network errors', () => {
  assert.equal(isTransientRoleError('401 Authorization Required'), false)
  assert.equal(isTransientRoleError('上游请求失败：401 Unauthorized'), false)
  assert.equal(isTransientRoleError('gateway 400 Upstream request failed: 401 Authorization Required'), false)
  assert.equal(isTransientRoleError('502 Bad Gateway'), true)
})

test('caller supplied worker names are preserved and retries use collision-free suffixes', async (t) => {
  const specs = []
  const ctx = {
    logger: { warn() {} },
    subagents: {
      async startActivation(input) {
        specs.push(input)
        if (specs.length === 1) {
          return {
            name: 'named-worker',
            result: Promise.resolve({ stopReason: 'error', diagnostic: '502 Bad Gateway', output: [] }),
            async dispose() {},
          }
        }
        return { name: 'named-worker-r2', result: Promise.resolve(completed('STATUS: ready\nFILES: none')), async dispose() {} }
      },
    },
  }
  const tool = makeTool(ctx, tempStore(t), 'exec', ROLE_DEFS.exec, { retryDelaysMs: [1] })
  const result = await tool.execute({ description: 'named', prompt: 'probe', name: 'named-worker' }, { agent: parentAgent() })
  assert.equal(result.kind, 'completed')
  assert.deepEqual(specs.map((spec) => spec.name), ['named-worker', 'named-worker-r2'])
})

test('orchestrator persona has one canonical prompt field without a duplicate alias', () => {
  const preset = buildOrchestratorPreset()
  const config = preset.plugins.find((row) => row.id === 'persona').config
  assert.equal(typeof config.prefix, 'string')
  assert.ok(config.prefix.includes('task ORCHESTRATOR'))
  assert.equal(Object.hasOwn(config, 'text'), false, 'host uses prefix || text; keeping both only duplicates configuration')
  assert.ok(config.prefix.includes('Bounded sizing, batching and dispatch discipline'))
  assert.ok(config.prefix.includes('Verification modes'))
})

test('tools/change handler does not re-enter syncAll (runaway recursion guard)', () => {
  const handlers = new Map()
  let restrictCalls = 0
  let getAllCalls = 0
  const visibleFor = () => {
    getAllCalls += 1
    return ['subagent_plan', 'subagent_exec', 'subagent_verify', 'read', 'cua_run_code', (getAllCalls % 2 ? 'flip-a' : 'flip-b')].map((name) => ({ name }))
  }
  const session = { header: { agentPreset: 'orchestrator', delegationDepth: 0 } }
  const agent = {
    id: 'recursion-root',
    session,
    ctx: {
      get: (service) => service === 'agentPresets' ? { composedPreset: () => 'orchestrator' } : undefined,
      tools: {
        getAll: visibleFor,
        restrict(filter) {
          restrictCalls += 1
          if (restrictCalls > 100) throw new Error('runaway recursion')
          handlers.get('tools/change')?.()
          return () => {}
        },
      },
    },
  }
  const ctx = {
    on(event, fn) { handlers.set(event, fn) },
    effect() {},
    tools: { getAll: () => visibleFor() },
    agents: { list: () => [agent] },
  }
  assert.doesNotThrow(() => installGuard(ctx))
  assert.doesNotThrow(() => handlers.get('tools/change')?.())
  assert.ok(restrictCalls <= 6, 'expected bounded restrict calls, got ' + restrictCalls)
})
