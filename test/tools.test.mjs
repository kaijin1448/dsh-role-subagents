import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/tools.js'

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
        return { name: 'agent-test-' + calls.length }
      },
    },
  }
  apply(fakeCtx, { dataDir: dir })
  assert.equal(registered.length, 3)
  assert.deepEqual(registered.map((t) => t.name), ['subagent_plan', 'subagent_exec', 'subagent_verify'])
  for (const t of registered) {
    assert.equal(t.parameters.type, 'object')
    assert.equal(t.parameters.additionalProperties, false)
    assert.ok(Array.isArray(t.parameters.required))
    assert.equal(t.parameters.properties.provider, undefined)
    assert.equal(t.parameters.properties.model, undefined)
    assert.equal(t.parameters.properties.reasoning_effort, undefined)
    assert.equal(t.output.schema.type, 'object')
    const rendered = t.output.render({}, { kind: 'activation', name: 'x', text: 'hello' })
    assert.equal(rendered[0].text, 'hello')
  }

  const parent = { model: { current: () => ({ provider: 'example-provider', model: 'example-model', reasoningEffort: 'xhigh' }) } }
  const r1 = await registered[0].execute({ description: 'plan task', prompt: 'do plan' }, { agent: parent, signal: undefined })
  assert.equal(r1.name, 'agent-test-1')
  assert.equal(calls[0].agentPreset, 'orch-plan')
  assert.equal(calls[0].delivery, 'parent')
  assert.equal(calls[0].provider, 'spawn')
  // default inherit + default effort follows current parent route
  assert.deepEqual(calls[0].agentOptions, { provider: 'example-provider', model: 'example-model' })

  const cfgFile = path.join(dir, 'roles.json')
  const raw = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  raw.roles.exec = { provider: 'second-provider', model: 'second-model', reasoningEffort: 'low' }
  fs.writeFileSync(cfgFile, JSON.stringify(raw, null, 2), 'utf8')

  await registered[1].execute({ description: 'exec task', prompt: 'implement slice 1', name: 'exec-s1' }, { agent: parent })
  assert.equal(calls[1].agentPreset, 'orch-exec')
  assert.equal(calls[1].name, 'exec-s1')
  assert.deepEqual(calls[1].agentOptions, { provider: 'second-provider', model: 'second-model', reasoningEffort: 'low' })

  // specific model + default effort omits reasoningEffort
  const raw2 = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  raw2.roles.verify = { provider: 'second-provider', model: 'verify-model', reasoningEffort: 'default' }
  fs.writeFileSync(cfgFile, JSON.stringify(raw2, null, 2), 'utf8')
  await registered[2].execute({ description: 'verify task', prompt: 'run tests' }, { agent: parent })
  assert.equal(calls[2].agentPreset, 'orch-verify')
  assert.deepEqual(calls[2].agentOptions, { provider: 'second-provider', model: 'verify-model' })

  // Merged verify tool with optional mode parameter sharing verify's model & effort settings
  assert.deepEqual(registered[2].parameters.properties.mode.enum, ['verify', 'reverse'])
  assert.deepEqual(registered[2].parameters.required, ['description', 'prompt'])
  const raw3 = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
  raw3.roles.verify = { provider: 'second-provider', model: 'shared-verify-model', reasoningEffort: 'xhigh' }
  fs.writeFileSync(cfgFile, JSON.stringify(raw3, null, 2), 'utf8')
  await registered[2].execute({ description: 'normal check', prompt: 'check criteria' }, { agent: parent })
  assert.equal(calls[3].agentPreset, 'orch-verify')
  assert.deepEqual(calls[3].agentOptions, { provider: 'second-provider', model: 'shared-verify-model', reasoningEffort: 'xhigh' })
  assert.ok(!calls[3].prompt[0].text.includes('MODE: REVERSE VERIFICATION'), 'default mode omits reverse brief')

  await registered[2].execute({ description: 'reverse check', prompt: 'try to falsify', mode: 'reverse' }, { agent: parent })
  assert.equal(calls[4].agentPreset, 'orch-verify')
  assert.deepEqual(calls[4].agentOptions, { provider: 'second-provider', model: 'shared-verify-model', reasoningEffort: 'xhigh' }, 'reverse mode uses verify card model & effort')
  assert.ok(calls[4].prompt[0].text.includes('MODE: REVERSE VERIFICATION'), 'reverse mode brief hard-injected by tool code')
  assert.ok(calls[4].prompt[0].text.includes('VERDICT: PASS'), 'reverse brief uses unified VERDICT contract')
  assert.ok(calls[4].prompt[0].text.includes('try to falsify'), 'original prompt preserved after injected brief')

  fakeCtx.subagents.startActivation = async () => { throw new Error('model not found') }
  await assert.rejects(() => registered[0].execute({ description: 'd', prompt: 'p' }, { agent: parent }), /设置 → 编排模式.*model not found/)

  console.log('tools.test.mjs PASS')
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
