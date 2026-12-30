import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROLE_PRESETS } from '../lib/presets.js'
import { buildOrchestratorPreset } from '../lib/orchestrator-preset.js'
import { makeTool } from '../lib/tools.js'
import { createStore, ROLE_DEFS } from '../lib/store.js'

function personaOf(preset) {
  const row = preset.plugins.find((r) => r && r.id === 'persona')
  const text = row && row.config && (row.config.prefix || row.config.text)
  assert.ok(typeof text === 'string', preset.id + ' has persona row')
  return text
}

// 1. Bundled orchestrator main prompt: bounded sizing + fast verification absorbed, root hard rules intact
{
  const p = buildOrchestratorPreset()
  const text = personaOf(p)
  assert.ok(text.includes('## Bounded sizing, batching and dispatch discipline'), 'orchestrator has bounded sizing/batching/dispatch section')
  assert.ok(text.includes('## Verification modes (criteria vs reverse') && text.includes('mode') && text.includes('subagent_verify'), 'orchestrator has merged verification modes section')
  assert.ok(text.includes('Default for routine code behavior changes') && text.includes('mode: "verify"'), 'routine code behavior changes default to fast closed-criteria verify mode')
  assert.ok(text.includes('Use `mode: "reverse"` ONLY when') && text.includes('3-5 concrete falsifiable propositions'), 'reverse mode reserved for high-risk / explicit / disputed cases with falsifiable propositions')
  assert.ok(/synchronous/i.test(text) && /never (?:call|poll).{0,12}wait_agent/i.test(text), 'orchestrator taught synchronous role tools and never to poll wait_agent')
  assert.equal(text.includes('subagent_reverse'), false, 'orchestrator prompt never references removed subagent_reverse tool')
  assert.ok(/never do the work yourself/i.test(text) && text.includes('structurally blocked and hidden'), 'root strictly forbidden from doing work itself')
  assert.ok(/batch dispatches in ONE assistant response/i.test(text), 'same-response parallel dispatch batching rule stated')
  assert.ok(text.includes('smallest independently verifiable'), 'slice granularity rule stated')
  assert.ok(text.includes('todo_write'), 'uses real todo_write tool for ledger')
  assert.ok(text.includes('in place') || text.includes('in-place'), 'in-place fix loop stated')
  // Hard boundaries that lim-any did not have must remain intact
  assert.ok(text.includes('Read worker receipts before chaining') && text.includes('STATUS: ready'), 'receipt-driven dispatch rule stated')
  assert.ok(text.includes('Your tool catalog is masked by strict allowlist'), 'strict allowlist root catalog stated')
  assert.ok(text.includes('### 6. Requirement corrections'), 'requirement-correction stop rule stated')
  assert.ok(/stop after 3 failed fix rounds/i.test(text), 'bounded fix-round cap preserved')
}

// 2. Role sub-presets personas: bounded analysis / small-step verification / closed-criteria verdict
{
  const byId = Object.fromEntries(ROLE_PRESETS.map((p) => [p.id, p]))
  const planText = personaOf(byId['orch-plan'])
  assert.ok(planText.includes('Bounded read-only investigation / planning discipline'), 'plan has bounded analysis/investigation section')
  assert.ok(planText.includes('smallest independently verifiable'), 'plan slice granularity stated')
  assert.ok(planText.includes('Do not modify business source files'), 'plan read-only business boundary preserved')
  assert.ok(planText.includes('Do not delegate the work further'), 'plan no-recursive-delegation preserved')
  assert.ok(planText.includes('15–20 tool calls'), 'plan has bounded tool-call budget to prevent 40-minute roaming')
  for (const rp of ROLE_PRESETS) {
    const rt = personaOf(rp)
    assert.ok(rt.includes('mcp__context-mode__ctx_resume') && rt.includes('Timeline'), rp.id + ' counters ctx_resume and Timeline ID chase')
    const ids = rp.plugins.map((r) => r.id)
    assert.equal(ids.includes('tool-subagent-control'), false, rp.id + ' omits subagent-control messaging tools')
    assert.equal(ids.includes('tool-goal'), false, rp.id + ' omits goal-loop tool')
    assert.equal(ids.includes('tool-ask-user'), false, rp.id + ' omits interactive user-question tool')
  }

  const execText = personaOf(byId['orch-exec'])
  assert.ok(execText.includes('Small-step fast-verification loop'), 'exec has small-step verification section')
  assert.ok(execText.includes('characterization test'), 'exec characterization-test-first rule stated')
  assert.ok(execText.includes('Do not create git commits or push'), 'exec no-git-push rule preserved')
  assert.ok(execText.includes('Do not delegate the work further'), 'exec no-recursive-delegation preserved')

  const verifyText = personaOf(byId['orch-verify'])
  assert.ok(verifyText.includes('closed list of acceptance criteria'), 'verify closed criteria rule stated')
  assert.ok(verifyText.includes('RISKS'), 'out-of-brief risks separated from FAIL')
  assert.ok(verifyText.includes('VERDICT: PASS') && verifyText.includes('VERDICT: FAIL') && verifyText.includes('VERDICT: BLOCKED'), 'verdict contract intact')
  assert.ok(verifyText.includes('VERY FIRST character') && verifyText.includes('no leading bold'), 'verify strict first-character verdict format rule')
  assert.ok(verifyText.includes('CONFIRMED_ISSUE') && verifyText.includes('HELD'), 'merged verify persona also contains falsification discipline for reverse mode')
  assert.ok(verifyText.includes('Do not modify business source files'), 'verify role never modifies business source files in either mode')
  assert.ok(!verifyText.includes('REVERSE_VERDICT'), 'unified VERDICT label only, no separate REVERSE_VERDICT label')
  assert.equal(byId['orch-reverse'], undefined, 'orch-reverse role preset removed')
  assert.equal(ROLE_DEFS.reverse, undefined, 'reverse ROLE_DEFS removed')
}

// 3. Role tool descriptions given to the orchestrator model guide slice sizing and closed-criteria checks
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-absorb-test-'))
  try {
    const store = createStore({ file: path.join(dir, 'roles.json') })
    const fakeCtx = { subagents: {} }
    const tools = Object.fromEntries(['plan', 'exec', 'verify'].map((k) => {
      const t = makeTool(fakeCtx, store, k, ROLE_DEFS[k])
      assert.deepEqual(Object.keys(t.parameters.properties).sort(), k === 'verify' ? ['description', 'mode', 'name', 'prompt'] : ['description', 'name', 'prompt'])
      assert.equal(t.parameters.additionalProperties, false)
      return [k, t]
    }))
    assert.ok(/independently verifiable slice/i.test(tools.exec.description), 'exec tool desc guides slice sizing')
    assert.ok(/bounded/i.test(tools.plan.description), 'plan tool desc guides bounded analysis')
    assert.ok(/closed acceptance criteria/i.test(tools.verify.description), 'verify tool desc guides closed criteria')
    assert.ok(/mode/i.test(tools.verify.description) && /falsif/i.test(tools.verify.description), 'verify tool desc documents mode parameter including falsification mode')
    for (const k of ['plan', 'exec', 'verify']) {
      assert.ok(tools[k].description.includes('(编排模式)'), k + ' tool desc points to renamed settings page (编排模式)')
      assert.match(tools[k].description, /synchronous/i, k + ' tool desc states synchronous blocking return')
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}

// 4. Property over multiple calls: text sections are stable across factory clones and never pull in lim-any config rows
{
  for (let i = 0; i < 5; i++) {
    const p = buildOrchestratorPreset()
    const s = JSON.stringify(p)
    assert.equal(s.includes('modelDiscovery'), false, 'no modelDiscovery pulled from lim-any')
    assert.equal(s.includes('"modelSelection":true'), false, 'no modelSelection:true pulled from lim-any')
    assert.equal(s.includes('"id":"lim-any"'), false, 'does not register lim-any preset')
    const fetchWeb = (function findWeb(rows) {
      for (const r of rows || []) {
        if (r && r.id === 'tool-web') return r
        const inCfg = r && Array.isArray(r.config) ? findWeb(r.config) : null
        if (inCfg) return inCfg
      }
      return null
    })(p.plugins)
    assert.equal(fetchWeb && fetchWeb.config && fetchWeb.config.fetch, false, 'orchestrator web fetch stays false')
  }
}

console.log('absorbed-method.test.mjs PASS')
