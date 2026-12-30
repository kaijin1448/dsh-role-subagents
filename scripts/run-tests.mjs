import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const files = ['test/store.test.mjs', 'test/tools.test.mjs', 'test/panel.test.mjs', 'test/runtime.test.mjs', 'test/orchestrator-bundle.test.mjs', 'test/absorbed-method.test.mjs', 'test/args-validation.test.mjs', 'test/panel-tabs.test.mjs', 'test/regression-fixes.test.mjs']
let failed = 0
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(root, f)], { stdio: 'inherit' })
  if (r.status !== 0) failed++
}
process.exit(failed ? 1 : 0)
