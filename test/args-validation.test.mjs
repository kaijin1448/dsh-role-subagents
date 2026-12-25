import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/tools.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-args-val-'))
try {
  const calls = []
  const fakeCtx = {
    logger: { info() {}, warn() {} },
    tools: { register() {} },
    subagents: {
      async startActivation(spec) {
        calls.push(spec)
        return {
          name: 'spawn-' + calls.length,
          result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: 'ok' }] }),
          async dispose() {},
        }
      },
    },
  }
  apply(fakeCtx, { dataDir: dir })
  // Grab registered tool instances by re-capturing from apply via fakeCtx
  const regTools = []
  apply({ ...fakeCtx, tools: { register(t) { regTools.push(t) } } }, { dataDir: dir })
  const planTool = regTools.find((t) => t.name === 'subagent_plan')
  assert.ok(planTool)
  const verifyTool = regTools.find((t) => t.name === 'subagent_verify')
  assert.ok(verifyTool)

  const execCtx = { agent: { model: { current: () => ({ provider: 'p', model: 'm' }) } }, signal: undefined }

  async function expectInvalidFor(tool, args, label) {
    const before = calls.length
    let caught = null
    try { await tool.execute(args, execCtx) } catch (e) { caught = e }
    assert.ok(caught, `${label}: expected execute() to reject, but it succeeded`)
    assert.equal(caught.code, 'INVALID_ARGS', `${label}: expected INVALID_ARGS code, got ${caught.code} (${caught.message})`)
    assert.equal(calls.length, before, `${label}: rejected args must not spawn any subagent`)
  }
  const expectInvalid = (args, label) => expectInvalidFor(planTool, args, label)

  // Deterministic negative cases (the exact holes found by official-pipeline reverse probes)
  await expectInvalid({ description: 'd', prompt: 'p', provider: 'evil', model: 'evil-model', reasoning_effort: 'low' }, 'explicit model fields')
  await expectInvalid({ description: 'd', prompt: 'p', model: 'evil-model' }, 'model field only')
  await expectInvalid({ description: 'd', prompt: 'p', foo: 123 }, 'unknown foo field')
  await expectInvalid({ prompt: 'p' }, 'missing description')
  await expectInvalid({ description: 'd' }, 'missing prompt')
  await expectInvalid({ description: 123, prompt: 'p' }, 'numeric description')
  await expectInvalid({ description: 'd', prompt: { text: 'p' } }, 'object prompt')
  await expectInvalid({ description: 'd', prompt: 'p', name: 42 }, 'numeric name')
  await expectInvalid(null, 'null args')
  await expectInvalid('string-args', 'string args')
  await expectInvalid([], 'array args')

  // Property test: 40 randomized extra-property names must ALL be rejected with zero spawns
  let seed = 20261225
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'
  for (let i = 0; i < 40; i++) {
    let k = ''
    const len = 1 + Math.floor(rand() * 10)
    for (let j = 0; j < len; j++) k += alphabet[Math.floor(rand() * alphabet.length)]
    const extra = { [`extra_${k}${i}`]: Math.floor(rand() * 1000) }
    await expectInvalid({ description: 'd', prompt: 'p', ...extra }, `random extra key #${i} (${k}${i})`)
    await expectInvalidFor(verifyTool, { description: 'd', prompt: 'p', ...extra }, `verify tool random extra key #${i}`)
  }
  await expectInvalidFor(verifyTool, { description: 'd', prompt: 'p', mode: 'bogus-mode' }, 'verify invalid mode enum value')
  await expectInvalidFor(verifyTool, { description: 'd', prompt: 'p', mode: 123 }, 'verify numeric mode value')
  await expectInvalidFor(verifyTool, { description: 'd', prompt: 'p', mode: 'reverse', model: 'x' }, 'verify mode with explicit model param')

  // Positive controls still pass
  const beforeOk = calls.length
  await planTool.execute({ description: 'ok', prompt: 'do plan' }, execCtx)
  await planTool.execute({ description: 'ok2', prompt: 'do plan 2', name: 'named-1' }, execCtx)
  await verifyTool.execute({ description: 'ok3', prompt: 'v1', mode: 'verify' }, execCtx)
  await verifyTool.execute({ description: 'ok4', prompt: 'v2', mode: 'reverse' }, execCtx)
  assert.equal(calls.length, beforeOk + 4, 'valid args including verify mode values spawn normally')

  // Failure error message must point to renamed settings page 编排模式
  fakeCtx.subagents.startActivation = async () => { throw new Error('model not found') }
  await assert.rejects(
    () => planTool.execute({ description: 'd', prompt: 'p' }, execCtx),
    (e) => /设置 → 编排模式/.test(e.message) && !e.message.includes('设置 → 角色子智能体') && /model not found/.test(e.message),
  )

  console.log('args-validation.test.mjs PASS')
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
