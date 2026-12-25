import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { createStore } from '../lib/store.js'
import { createPanelHandler } from '../lib/panel.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmodels-panel-'))
try {
  const store = createStore({ file: path.join(dir, 'roles.json') })
  const fakeCtx = {
    get(name) {
      if (name !== 'llm') return undefined
      return {
        listProviders() { return [{ id: 'example-provider', displayName: 'Example Provider' }, { id: 'second-provider', displayName: 'Second Provider' }] },
        async listModels(p) {
          return p === 'example-provider' ? [{ id: 'example-model', name: 'Example Model' }] : [{ id: 'second-model', name: 'Second Model' }]
        },
        async resolveModelInfo(p, m) {
          return { provider: p, id: m, name: m, reasoning: { efforts: [{ id: 'low', name: 'low' }, { id: 'high', name: 'high' }, { id: 'xhigh', name: 'xhigh' }], defaultEffort: 'low' } }
        },
      }
    },
  }
  const handle = createPanelHandler({ ctx: fakeCtx, store })

  function runReq(method, body, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = new EventEmitter()
      req.method = method
      req.url = '/role-subagents/panel'
      req.headers = Object.assign({ 'content-type': 'application/json' }, headers)
      const res = {
        status: 0, body: null,
        writeHead(s) { this.status = s },
        end(text) { this.body = JSON.parse(text); resolve(res) },
      }
      Promise.resolve(handle(req, res)).catch(reject)
      setImmediate(() => {
        if (body !== undefined) req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
        req.emit('end')
      })
    })
  }

  const getRes = await runReq('GET')
  assert.equal(getRes.status, 200)
  assert.equal(getRes.body.ok, true)
  assert.equal(getRes.body.state.catalog.ok, true)
  assert.equal(getRes.body.state.catalog.groups.length, 2)
  assert.equal(getRes.body.state.catalog.groups[0].models[0].efforts.length, 3)
  assert.equal(getRes.body.state.roleDefs.length, 4)
  assert.deepEqual(getRes.body.state.roleDefs[3], {
    key: 'reverse', label: '反向验收', toolName: 'subagent_reverse', summary: getRes.body.state.roleDefs[3].summary,
  })
  assert.ok(getRes.body.state.roles.reverse)

  const planBeforeReverseSave = store.getRoles().plan
  const saveReverse = await runReq('POST', { action: 'save', roles: { reverse: { provider: 'example-provider', model: 'example-model', reasoningEffort: 'high' } } })
  assert.equal(saveReverse.body.ok, true)
  assert.equal(store.getRoles().reverse.model, 'example-model')
  assert.deepEqual(store.getRoles().plan, planBeforeReverseSave, 'partial reverse save leaves other roles untouched')

  const clientSrc = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(clientSrc.includes("key: 'reverse'") && clientSrc.includes('反向验收'), 'client fallback roleDefs includes reverse card')

  const badEffort = await runReq('POST', { action: 'save', roles: { plan: { provider: 'example-provider', model: 'example-model', reasoningEffort: 'max' } } })
  assert.equal(badEffort.body.ok, false)
  assert.match(badEffort.body.error, /不支持推理档位/)
  assert.equal(store.getRoles().plan.provider, 'inherit')

  const goodSave = await runReq('POST', { action: 'save', roles: { plan: { provider: 'example-provider', model: 'example-model', reasoningEffort: 'high' }, exec: { provider: 'inherit', model: '', reasoningEffort: 'default' } } })
  assert.equal(goodSave.body.ok, true)
  assert.equal(store.getRoles().plan.reasoningEffort, 'high')
  assert.equal(store.getRoles().exec.provider, 'inherit')

  const badOrigin = await runReq('POST', { action: 'save', roles: {} }, { origin: 'http://evil.example', host: '127.0.0.1' })
  assert.equal(badOrigin.status, 403)

  console.log('panel.test.mjs PASS')
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
