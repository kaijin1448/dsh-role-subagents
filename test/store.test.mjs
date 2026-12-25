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
  assert.equal(init.reverse, undefined)
  assert.deepEqual(Object.keys(init), ['plan', 'exec', 'verify'])

  // Migration property: pre-existing 4-role roles.json (from split-release local state) drops stale reverse key cleanly
  {
    const legacyFile = path.join(dir, 'legacy-roles.json')
    fs.writeFileSync(legacyFile, JSON.stringify({
      version: 1,
      roles: {
        plan: { provider: 'p1', model: 'm1', reasoningEffort: 'high' },
        exec: { provider: 'p2', model: 'm2', reasoningEffort: 'low' },
        verify: { provider: 'inherit', model: '', reasoningEffort: 'medium' },
        reverse: { provider: 'p-old-rev', model: 'old-rev-m', reasoningEffort: 'xhigh' },
      },
    }), 'utf8')
    const migStore = createStore({ file: legacyFile })
    const mig = migStore.getRoles()
    assert.equal(mig.plan.model, 'm1')
    assert.equal(mig.exec.provider, 'p2')
    assert.equal(mig.verify.reasoningEffort, 'medium')
    assert.equal(mig.reverse, undefined)
    migStore.saveRoles(mig)
    const onDisk = JSON.parse(fs.readFileSync(legacyFile, 'utf8'))
    assert.deepEqual(Object.keys(onDisk.roles).sort(), ['exec', 'plan', 'verify'], 'stale reverse key removed from roles.json on save')
  }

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
