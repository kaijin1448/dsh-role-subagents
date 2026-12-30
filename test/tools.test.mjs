import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, makeTool, isTransientRoleError, resolveRoleBudgetMs, ROLE_BUDGET_DEFAULTS_MS } from '../lib/tools.js'
import { createStore, ROLE_DEFS } from '../lib/store.js'

function completedResult(text) {
  return { stopReason: 'completed', output: [{ type: 'text', text }] }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmodels-tools-'))
try {
  const registered = []
  const calls = []
  const fakeCtx = {
    logger: { info() {}, warn() {} },
    tools: { register(t) { registered.push(t) } },
    subagents: {
      async startActivation(spec) {
        calls.push(spec)
        const report = spec.agentPreset === 'orch-verify'
          ? 'VERDICT: PASS\nFINAL REPORT #' + calls.length
          : 'STATUS: ready\nFILES: none\nFINAL REPORT #' + calls.length
        return {
          name: 'agent-test-' + calls.length,
          result: Promise.resolve(completedResult(report)),
          async dispose() {},
        }
      },
    },
  }
  apply(fakeCtx, { dataDir: dir, retryDelaysMs: [5, 5] })
  assert.equal(registered.length, 3)
  assert.deepEqual(registered.map((t) => t.name), ['subagent_plan', 'subagent_exec', 'subagent_verify'])
  for (const t of registered) {
    assert.equal(t.parameters.type, 'object')
    assert.equal(t.parameters.additionalProperties, false)
    assert.ok(Array.isArray(t.parameters.required))
    assert.equal(t.parameters.properties.provider, undefined)
    assert.equal(t.parameters.properties.model, undefined)
    assert.equal(t.parameters.properties.reasoning_effort, undefined)
    assert.equal(t.timeoutMs, undefined, 'no host tool-level timeout on long synchronous worker runs')
    assert.match(t.description, /SYNCHRONOUS/)
    assert.match(t.description, /never call wait_agent/i)
    assert.equal(t.output.schema.type, 'object')
    const rendered = t.output.render({}, { kind: 'completed', name: 'x', text: 'hello' })
    assert.equal(rendered[0].text, 'hello')
  }

  const parent = { model: { current: () => ({ provider: 'example-provider', model: 'example-model', reasoningEffort: 'xhigh' }) }, session: { header: { delegationDepth: 0 } } }
  const r1 = await registered[0].execute({ description: 'plan task', prompt: 'do plan' }, { agent: parent, signal: undefined })
  assert.equal(r1.kind, 'completed')
  assert.ok(r1.text.includes('FINAL REPORT #1'), 'returns child final report synchronously in tool text')
  assert.equal(calls[0].agentPreset, 'orch-plan')
  assert.equal(calls[0].delivery, 'caller', 'caller delivery suppresses mid-run/settlement message spam to root model')
  assert.equal(calls[0].maxDepth, 1, 'child at depth 1 capped so it cannot spawn grandchildren')
  assert.equal(calls[0].provider, 'spawn')
  assert.ok(calls[0].prompt[0].text.includes('EXECUTION CONTRACT'), 'prompt includes fresh-worker execution contract')
  assert.match(calls[0].prompt[0].text, /ignore any "Shared task planning"/i, 'contract counters Timeline ID chase')
  // default inherit + default effort follows current parent route, plus maxTokens cap
  assert.deepEqual(calls[0].agentOptions, { provider: 'example-provider', model: 'example-model', reasoningEffort: undefined, maxTokens: 32768 })

  const cfgFile = path.join(dir, 'roles.json')
  const raw = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  raw.roles.exec = { provider: 'second-provider', model: 'second-model', reasoningEffort: 'low' }
  fs.writeFileSync(cfgFile, JSON.stringify(raw, null, 2), 'utf8')

  const r2 = await registered[1].execute({ description: 'exec task', prompt: 'implement slice 1', name: 'exec-s1' }, { agent: parent })
  assert.equal(r2.kind, 'completed')
  assert.equal(calls[1].agentPreset, 'orch-exec')
  assert.equal(calls[1].name, 'exec-s1', 'caller supplied worker name reaches startActivation')
  assert.equal(calls[1].label, 'exec task', 'label preserved for UI display')
  assert.deepEqual(calls[1].agentOptions, { provider: 'second-provider', model: 'second-model', reasoningEffort: 'low', maxTokens: 32768 })

  // specific model + default effort omits reasoningEffort
  const raw2 = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  raw2.roles.verify = { provider: 'second-provider', model: 'verify-model', reasoningEffort: 'default' }
  fs.writeFileSync(cfgFile, JSON.stringify(raw2, null, 2), 'utf8')
  await registered[2].execute({ description: 'verify task', prompt: 'run tests' }, { agent: parent })
  assert.equal(calls[2].agentPreset, 'orch-verify')
  assert.deepEqual(calls[2].agentOptions, { provider: 'second-provider', model: 'verify-model', reasoningEffort: undefined, maxTokens: 32768 })

  // Merged verify tool with optional mode parameter sharing verify's model & effort settings
  assert.deepEqual(registered[2].parameters.properties.mode.enum, ['verify', 'reverse'])
  assert.deepEqual(registered[2].parameters.required, ['description', 'prompt'])
  const raw3 = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  raw3.roles.verify = { provider: 'second-provider', model: 'shared-verify-model', reasoningEffort: 'xhigh' }
  fs.writeFileSync(cfgFile, JSON.stringify(raw3, null, 2), 'utf8')
  await registered[2].execute({ description: 'normal check', prompt: 'check criteria' }, { agent: parent })
  assert.equal(calls[3].agentPreset, 'orch-verify')
  assert.deepEqual(calls[3].agentOptions, { provider: 'second-provider', model: 'shared-verify-model', reasoningEffort: 'xhigh', maxTokens: 32768 })
  assert.ok(!calls[3].prompt[0].text.includes('MODE: REVERSE VERIFICATION'), 'default mode omits reverse brief')

  await registered[2].execute({ description: 'reverse check', prompt: 'try to falsify', mode: 'reverse' }, { agent: parent })
  assert.equal(calls[4].agentPreset, 'orch-verify')
  assert.deepEqual(calls[4].agentOptions, { provider: 'second-provider', model: 'shared-verify-model', reasoningEffort: 'xhigh', maxTokens: 32768 }, 'reverse mode uses verify card model & effort')
  assert.ok(calls[4].prompt[0].text.includes('MODE: REVERSE VERIFICATION'), 'reverse mode brief hard-injected by tool code')
  assert.ok(calls[4].prompt[0].text.includes('VERDICT: PASS'), 'reverse brief uses unified VERDICT contract')
  assert.ok(calls[4].prompt[0].text.includes('try to falsify'), 'original prompt preserved after injected brief')

  fakeCtx.subagents.startActivation = async () => { throw new Error('model not found') }
  await assert.rejects(() => registered[0].execute({ description: 'd', prompt: 'p' }, { agent: parent }), /设置 → 编排模式.*model not found/)

  // --- Synchronous blocking + concurrency behavior ---
  {
    const store = createStore({ file: path.join(dir, 'roles.json') })
    const deferreds = []
    const concurrentStarts = []
    const ctx2 = {
      logger: { warn() {} },
      subagents: {
        async startActivation() {
          let resolveFn
          const p = new Promise((res) => { resolveFn = res })
          deferreds.push(resolveFn)
          concurrentStarts.push(deferreds.length)
          return { name: 'conc-' + deferreds.length, result: p, async dispose() {} }
        },
      },
    }
    const tool = makeTool(ctx2, store, 'exec', ROLE_DEFS.exec, { retryDelaysMs: [1] })
    let finished1 = false
    let finished2 = false
    const p1 = tool.execute({ description: 'slice A', prompt: 'do A' }, { agent: parent }).then((r) => { finished1 = true; return r })
    const p2 = tool.execute({ description: 'slice B', prompt: 'do B' }, { agent: parent }).then((r) => { finished2 = true; return r })
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(concurrentStarts.length, 2, 'both subagent_exec calls start concurrently without waiting for each other')
    assert.equal(finished1 || finished2, false, 'execute calls stay pending until worker result settles')
    deferreds[1](completedResult('STATUS: ready\nFILES: none\nB report done'))
    const rB = await p2
    assert.equal(finished2, true)
    assert.equal(finished1, false, 'slice A still pending independently')
    assert.ok(rB.text.includes('B report done'))
    deferreds[0](completedResult('STATUS: ready\nFILES: none\nA report done'))
    const rA = await p1
    assert.ok(rA.text.includes('A report done'))
  }

  // --- Transient gateway 400/ECONNRESET retry inside tool (no root re-dispatch) ---
  {
    assert.equal(isTransientRoleError('example-gateway API error (400): {"message":"Upstream request failed","type":"upstream_error"}'), true)
    assert.equal(isTransientRoleError('Connection error.: read ECONNRESET'), true)
    assert.equal(isTransientRoleError('pi-ai stream idle timeout after 300000ms'), true)
    assert.equal(isTransientRoleError('model not found'), false)

    const store = createStore({ file: path.join(dir, 'roles.json') })
    let n = 0
    const retryCtx = {
      logger: { warn() {} },
      subagents: {
        async startActivation() {
          n++
          if (n === 1) {
            return {
              name: 'flaky-1',
              result: Promise.resolve({
                stopReason: 'error',
                diagnostic: 'example-gateway API error (400): {"message":"Upstream request failed","type":"upstream_error"}',
                output: [{ type: 'text', text: 'partial findings before 400' }],
              }),
              async dispose() {},
            }
          }
          return { name: 'flaky-2', result: Promise.resolve(completedResult('STATUS: ready\nFILES: none\nrecovered final report')), async dispose() {} }
        },
      },
    }
    const tool = makeTool(retryCtx, store, 'exec', ROLE_DEFS.exec, { retryDelaysMs: [10, 10] })
    const r = await tool.execute({ description: 'flaky task', prompt: 'do it' }, { agent: parent })
    assert.equal(r.kind, 'completed', 'transient gateway 400 is retried internally until success')
    assert.equal(n, 2, 'exactly one retry needed')
    assert.ok(r.text.includes('recovered final report') && r.text.includes('第 2 次尝试'))
  }

  // --- Non-transient child failure: no blind retry, returns structured error with partial progress ---
  {
    const store = createStore({ file: path.join(dir, 'roles.json') })
    let n = 0
    const failCtx = {
      logger: { warn() {} },
      subagents: {
        async startActivation() {
          n++
          return {
            name: 'fail-' + n,
            result: Promise.resolve({ stopReason: 'error', diagnostic: 'tool parameter schema rejected by validator', output: [{ type: 'text', text: 'partial state: edited Foo.cs' }] }),
            async dispose() {},
          }
        },
      },
    }
    const tool = makeTool(failCtx, store, 'exec', ROLE_DEFS.exec, { retryDelaysMs: [1, 1] })
    const r = await tool.execute({ description: 'bad task', prompt: 'do it' }, { agent: parent })
    assert.equal(r.kind, 'error')
    assert.equal(n, 1, 'non-transient failure is not retried blindly')
    assert.ok(r.text.includes('partial state: edited Foo.cs') && r.text.includes('不要'))
  }

  // --- Abort during running child cascades dispose and rejects with AbortError ---
  {
    const store = createStore({ file: path.join(dir, 'roles.json') })
    let disposeCount = 0
    const ac = new AbortController()
    const abortCtx = {
      logger: { warn() {} },
      subagents: {
        async startActivation() {
          return {
            name: 'long-run',
            result: new Promise(() => {}),
            async dispose() { disposeCount++ },
          }
        },
      },
    }
    const tool = makeTool(abortCtx, store, 'exec', ROLE_DEFS.exec, { retryDelaysMs: [10] })
    const p = tool.execute({ description: 'slow', prompt: 'slow' }, { agent: parent, signal: ac.signal })
    setTimeout(() => ac.abort(), 20)
    await assert.rejects(() => p, (e) => e && e.name === 'AbortError')
    assert.ok(disposeCount >= 1, 'aborting parent signal disposes the running child activation')
  }

  // --- Receipt contract: STATUS/FILES (plan/exec) & VERDICT (verify) drive business success ---
  {
    const { parseWorkerReceipt } = await import('../lib/tools.js')
    assert.deepEqual(parseWorkerReceipt('STATUS: ready\nFILES: C:\\w\\A.cs, C:\\w\\B.cs\nWHAT: ok', 'exec'),
      { declared: 'STATUS: ready', files: 'C:\\w\\A.cs, C:\\w\\B.cs', kind: 'completed' })
    assert.equal(parseWorkerReceipt('STATUS: blocked\nFILES: none\nBLOCKERS: root missing', 'exec').kind, 'error')
    assert.equal(parseWorkerReceipt('STATUS: failed\nFILES: none', 'exec').kind, 'error')
    assert.equal(parseWorkerReceipt('VERDICT: FAIL\nFILES: none\nrepro...', 'verify').kind, 'error')
    assert.equal(parseWorkerReceipt('VERDICT: BLOCKED\nFILES: none', 'verify').kind, 'error')
    assert.equal(parseWorkerReceipt('VERDICT: PASS\nFILES: none', 'verify').kind, 'completed')
    assert.equal(parseWorkerReceipt('plain report without receipt', 'exec').kind, 'error', 'missing receipt is a business failure')

    const mkKeepDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-receipt-'))
    try {
      const store = createStore({ file: path.join(mkKeepDir, 'roles.json') })
      const parentR = { model: { current: () => ({ provider: 'p', model: 'm' }) }, session: { header: { delegationDepth: 0 } } }
      const mkTool = (key, outText) => {
        const ctx = { logger: { warn() {} }, subagents: { async startActivation() { return { name: 'r1', result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: outText }] }), async dispose() {} } } } }
        return makeTool(ctx, store, key, ROLE_DEFS[key])
      }
      const rReady = await mkTool('exec', 'STATUS: ready\nFILES: C:\\w\\A.cs, C:\\w\\B.cs\nWHAT: changed A').execute({ description: 'done slice', prompt: 'do' }, { agent: parentR })
      assert.equal(rReady.kind, 'completed')
      assert.ok(rReady.text.includes('状态：STATUS: ready') && rReady.text.includes('文件：C:\\w\\A.cs'), 'header surfaces STATUS & FILES')
      const rBlocked = await mkTool('exec', 'STATUS: blocked\nFILES: none\nBLOCKERS: root missing C:\\missing').execute({ description: 'stuck slice', prompt: 'do' }, { agent: parentR })
      assert.equal(rBlocked.kind, 'error', 'completed process + STATUS: blocked is business error')
      assert.ok(rBlocked.text.includes('报告未完成'))
      const rVerifyFail = await mkTool('verify', 'VERDICT: FAIL\nFILES: none\nrepro cmd').execute({ description: 'verify x', prompt: 'check' }, { agent: parentR })
      assert.equal(rVerifyFail.kind, 'error', 'VERDICT: FAIL maps to error')
      assert.ok(rVerifyFail.text.includes('状态：VERDICT: FAIL'))
      const rVerifyPass = await mkTool('verify', 'VERDICT: PASS\nFILES: none\nall good').execute({ description: 'verify y', prompt: 'check' }, { agent: parentR })
      assert.equal(rVerifyPass.kind, 'completed')
      // prompt contract mentions receipt & budget
      const seen = []
      const ctxSpy = { logger: { warn() {} }, subagents: { async startActivation(spec) { seen.push(spec.prompt[0].text); return { name: 'x', result: Promise.resolve(completedResult('STATUS: ready\nFILES: none')), async dispose() {} } } } }
      const toolSpy = makeTool(ctxSpy, store, 'exec', ROLE_DEFS.exec)
      await toolSpy.execute({ description: 'd', prompt: 'do' }, { agent: parentR })
      assert.ok(seen[0].includes('[RECEIPT FORMAT') && seen[0].includes('STATUS: ready | blocked | failed') && seen[0].includes('Hard slice budget') && seen[0].includes('verify that root exists'))
      const ctxV = { logger: { warn() {} }, subagents: { async startActivation(spec) { seen.push(spec.prompt[0].text); return { name: 'v', result: Promise.resolve(completedResult('VERDICT: PASS\nFILES: none')), async dispose() {} } } } }
      await makeTool(ctxV, store, 'verify', ROLE_DEFS.verify).execute({ description: 'v', prompt: 'check' }, { agent: parentR })
      assert.ok(seen[1].includes('[RECEIPT FORMAT — verifier]') && seen[1].includes('VERDICT: PASS'))
    } finally {
      fs.rmSync(mkKeepDir, { recursive: true, force: true })
    }
  }

  // --- Per-role task budgets: defaults, config override, and timeout keeps partial progress ---
  {
    assert.equal(ROLE_BUDGET_DEFAULTS_MS.plan, 12 * 60 * 1000)
    assert.equal(ROLE_BUDGET_DEFAULTS_MS.exec, 20 * 60 * 1000)
    assert.equal(ROLE_BUDGET_DEFAULTS_MS.verify, 12 * 60 * 1000)
    assert.equal(resolveRoleBudgetMs('plan'), 12 * 60 * 1000)
    assert.equal(resolveRoleBudgetMs('exec', { budgetMinutes: { exec: 7 } }), 7 * 60 * 1000)
    assert.equal(resolveRoleBudgetMs('verify', { budgetsMs: { verify: 1234 } }), 1234)
    assert.equal(resolveRoleBudgetMs('exec', { attemptTimeoutMs: 99 }), 99, 'legacy attemptTimeoutMs override wins for tests')

    const store = createStore({ file: path.join(dir, 'roles.json') })
    let disposed = 0
    const slowCtx = {
      logger: { warn() {} },
      subagents: {
        async startActivation(spec) {
          let resolveResult
          const result = new Promise((r) => { resolveResult = r })
          return {
            name: 'slow-' + spec.label,
            result,
            async dispose() {
              disposed++
              resolveResult({ stopReason: 'aborted', output: [{ type: 'text', text: 'partial edits at Foo.cs kept on disk' }] })
            },
          }
        },
      },
    }
    const slowTool = makeTool(slowCtx, store, 'exec', ROLE_DEFS.exec, { budgetsMs: { exec: 30 } })
    const parentT = { model: { current: () => ({ provider: 'p', model: 'm' }) }, session: { header: { delegationDepth: 0 } } }
    const t0 = Date.now()
    // Keep the event loop alive: the tool's budget timer is unref'd by design.
    const keepAlive = setTimeout(() => {}, 2000)
    let rTimeout
    try {
      rTimeout = await slowTool.execute({ description: 'over budget', prompt: 'roam forever' }, { agent: parentT })
    } finally {
      clearTimeout(keepAlive)
    }
    assert.equal(rTimeout.kind, 'error')
    assert.ok(Date.now() - t0 < 2000, 'hard budget terminates promptly instead of waiting the default 20 minutes')
    assert.ok(rTimeout.text.includes('预算上限') && rTimeout.text.includes('partial edits at Foo.cs kept on disk'), 'timeout keeps partial progress in the failure report')
    assert.ok(disposed >= 1, 'timeout disposes the child')
    assert.ok(rTimeout.text.includes('不要从零重跑') || rTimeout.text.includes('更小的独立切片'), 'timeout tells root to narrow the slice instead of restating the whole task')
  }

  console.log('tools.test.mjs PASS')
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
