import path from 'node:path'
import { createStore, defaultDataDir } from './lib/store.js'
import { PANEL_PATH, createPanelHandler } from './lib/panel.js'
import { createRuntimeBridge } from './lib/runtime.js'
import { installOrchestratorGuard } from './lib/enforce-orchestrator.mjs'

export const name = 'dsh-role-subagents'
export const inject = []

export function apply(ctx, config = {}) {
  // Install on the host plane so hard guard + tool catalog masks apply even when a profile
  // statically declares `preset-orchestrator` with its own local enforce script.
  installOrchestratorGuard(ctx)

  const dir = typeof config.dataDir === 'string' && config.dataDir.trim() ? config.dataDir.trim() : defaultDataDir()
  const file = path.join(dir, 'roles.json')
  const store = createStore({ file })
  store.getRoles()

  // Self-contained role presets + orchestrator role tools (idempotent, cleans up on unload).
  const bridge = createRuntimeBridge(ctx, { dataDir: dir })
  bridge.start()
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => { void bridge.stop() }, 'dsh-role-subagents: runtime role registration')
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (scoped) => {
      const webServer = scoped.get?.('webServer') || scoped.webServer
      if (!webServer || typeof webServer.register !== 'function') {
        ctx.logger?.warn?.('dsh-role-subagents: 该 profile 无 webServer，角色模型面板不可用（角色工具仍可用）')
        return
      }
      const handler = createPanelHandler({ ctx, store })
      const dispose = webServer.register({ kind: 'exact', path: PANEL_PATH, handler })
      if (typeof scoped.effect === 'function') {
        scoped.effect(() => () => {
          try { if (typeof dispose === 'function') dispose() } catch {}
        }, 'dsh-role-subagents: panel route')
      }
    })
  }
  ctx.logger?.info?.('dsh-role-subagents: 配置已就绪 ' + file)
}
