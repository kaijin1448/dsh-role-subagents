let cached = null
let inflight = null
const CACHE_MS = 60_000

export async function buildCatalog(ctx, force = false) {
  const llm = ctx && typeof ctx.get === 'function' ? ctx.get('llm') : undefined
  if (!llm || typeof llm.listProviders !== 'function') {
    return { ok: false, error: '宿主未提供 llm 服务', groups: [] }
  }
  if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.data
  if (!force && inflight) return inflight
  inflight = doBuild(llm).then((data) => {
    cached = { at: Date.now(), data }
    inflight = null
    return data
  }).catch((error) => {
    inflight = null
    return { ok: false, error: error instanceof Error ? error.message : String(error), groups: [] }
  })
  return inflight
}

async function doBuild(llm) {
  const rawProviders = llm.listProviders() || []
  const groups = []
  const errors = []
  for (const p of rawProviders) {
    const pid = typeof p === 'string' ? p : (p && (p.id || p.provider))
    if (!pid || typeof pid !== 'string') continue
    const label = (p && (p.displayName || p.name)) || pid
    let models = []
    try {
      models = (await llm.listModels(pid)) || []
    } catch (error) {
      errors.push(pid + ': ' + (error instanceof Error ? error.message : String(error)))
      continue
    }
    const outModels = []
    for (const m of models.slice(0, 120)) {
      if (!m || typeof m.id !== 'string') continue
      let info = null
      try {
        if (typeof llm.resolveModelInfo === 'function') info = await llm.resolveModelInfo(pid, m.id)
      } catch {
        info = null
      }
      const r = info && info.reasoning
      const efforts = r && Array.isArray(r.efforts)
        ? r.efforts.map((e) => ({ id: e.id, name: e.name || e.id }))
        : []
      outModels.push({
        id: m.id,
        name: m.name || m.id,
        effortsDeclared: efforts.length > 0,
        efforts,
        defaultEffort: r && typeof r.defaultEffort === 'string' ? r.defaultEffort : null,
      })
    }
    if (outModels.length) groups.push({ provider: pid, label, models: outModels })
  }
  return { ok: true, groups, errors, generatedAt: new Date().toISOString() }
}

export async function validateRoleRoute(ctx, roleLabel, cfg) {
  if (cfg.provider === 'inherit') return
  const llm = ctx && typeof ctx.get === 'function' ? ctx.get('llm') : undefined
  if (!llm) throw new Error(roleLabel + '：宿主没有 llm 服务，无法校验模型路由')
  const providers = (llm.listProviders() || []).map((p) => (typeof p === 'string' ? p : (p.id || p.provider)))
  if (!providers.includes(cfg.provider)) {
    throw new Error(roleLabel + '：未注册的 provider「' + cfg.provider + '」')
  }
  let info = null
  try {
    info = typeof llm.resolveModelInfo === 'function' ? await llm.resolveModelInfo(cfg.provider, cfg.model) : null
  } catch (error) {
    throw new Error(roleLabel + '：模型路由 ' + cfg.provider + '/' + cfg.model + ' 不可用（' + (error && error.message ? error.message : String(error)) + '）')
  }
  const r = info && info.reasoning
  if (r && Array.isArray(r.efforts) && r.efforts.length > 0 && cfg.reasoningEffort !== 'default') {
    const ids = r.efforts.map((e) => e.id)
    if (!ids.includes(cfg.reasoningEffort)) {
      throw new Error(roleLabel + '：模型 ' + cfg.provider + '/' + cfg.model + ' 不支持推理档位「' + cfg.reasoningEffort + '」，支持的是：' + ids.join(' / ') + '（或选「默认档位」）')
    }
  }
}
