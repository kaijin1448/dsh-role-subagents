import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStore, DEFAULT_ROLES, defaultDataDir } from '../lib/store.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsmodels-store-'))
try {
  const file = path.join(dir, 'roles.json')
  const a = createStore({ file })
  const b = createStore({ file })
  const init = a.getRoles()
  assert.deepEqual(init, DEFAULT_ROLES)
  assert.equal(init.plan.provider, 'inherit')
  assert.equal(init.plan.reasoningEffort, 'default')

  a.saveRoles({ plan: { provider: 'example-provider', model: 'example-model', reasoningEffort: 'high' } })
  const seenByB = b.getRoles()
  assert.equal(seenByB.plan.provider, 'example-provider')
  assert.equal(seenByB.plan.model, 'example-model')
  assert.equal(seenByB.plan.reasoningEffort, 'high')
  assert.equal(seenByB.exec.model, DEFAULT_ROLES.exec.model)

  b.saveRoles({ exec: { provider: 'inherit', model: 'should-be-cleared', reasoningEffort: 'medium' } })
  const afterInherit = a.getRoles()
  assert.equal(afterInherit.exec.provider, 'inherit')
  assert.equal(afterInherit.exec.model, '')
  assert.equal(afterInherit.exec.reasoningEffort, 'medium')
  assert.equal(afterInherit.plan.model, 'example-model')

  assert.throws(() => a.saveRoles({ verify: { provider: 'example-provider', model: '', reasoningEffort: 'high' } }), /model 不能为空/)

  const leftovers = fs.readdirSync(dir).filter((f) => f.includes('.tmp-'))
  assert.equal(leftovers.length, 0)

  // defaultDataDir never embeds a literal user profile path in source
  const prevHome = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = 'X:/portable-dsh-home'
    assert.equal(defaultDataDir(), path.join('X:/portable-dsh-home', 'storages', 'dsh-role-subagents'))
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
  }

  console.log('store.test.mjs PASS')
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
