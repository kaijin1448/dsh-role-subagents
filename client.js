window.__ModuleLoader__.load({
  id: 'dsh-role-subagents',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    const React = require('react')
    const h = React.createElement
    const PANEL_URL = '/role-subagents/panel'
    const SECTION_ID = 'role-subagents'
    const SEP = '::'
    const COMMON_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

    const CSS = [
      '.rs-panel { max-width: 780px; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; }',
      '.rs-head { font-size: 15px; font-weight: 600; margin: 0 0 6px; }',
      '.rs-desc { color: var(--dsw-alias-label-secondary); margin-bottom: 18px; }',
      '.rs-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }',
      '.rs-card-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }',
      '.rs-title { font-weight: 600; font-size: 14px; }',
      '.rs-tool { color: var(--dsw-alias-label-dimmed); font-size: 12px; font-family: monospace; }',
      '.rs-summary { color: var(--dsw-alias-label-secondary); font-size: 12px; margin-bottom: 12px; }',
      '.rs-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }',
      '.rs-label { display: block; color: var(--dsw-alias-label-secondary); margin-bottom: 5px; font-size: 12px; }',
      '.rs-select { width: 100%; padding: 6px 9px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 13px; outline: none; }',
      '.rs-select:focus { border-color: var(--dsw-alias-brand-primary); }',
      '.rs-note { font-size: 12px; color: var(--dsw-alias-label-dimmed); margin-top: 6px; }',
      '.rs-actions { display: flex; align-items: center; gap: 10px; margin-top: 6px; flex-wrap: wrap; }',
      '.rs-btn { padding: 7px 14px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 13px; }',
      '.rs-btn-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: #fff; }',
      '.rs-btn:disabled { opacity: 0.55; cursor: default; }',
      '.rs-ok { color: var(--dsw-alias-state-success-primary); }',
      '.rs-err { color: var(--dsw-alias-state-error-primary); margin: 10px 0; white-space: pre-wrap; }',
      '@media (max-width: 640px) { .rs-grid { grid-template-columns: 1fr; } }',
    ].join('\n')

    function installStyles() {
      if (typeof document === 'undefined') return () => {}
      const existing = document.getElementById('dsh-role-subagents-style')
      if (existing !== null) return () => {}
      const style = document.createElement('style')
      style.id = 'dsh-role-subagents-style'
      style.dataset.plugin = 'dsh-role-subagents'
      style.textContent = CSS
      document.head.appendChild(style)
      return () => { try { style.remove() } catch {} }
    }

    function fetchJson(url, opts) {
      return fetch(url, Object.assign({ cache: 'no-store', headers: { accept: 'application/json' } }, opts || {})).then(function (r) {
        return r.json().catch(function () { return { ok: false, error: '服务返回了非 JSON 响应（HTTP ' + r.status + '）' } })
      })
    }

    function modelValue(role) {
      if (!role || !role.provider || role.provider === 'inherit') return 'inherit'
      return role.provider + SEP + (role.model || '')
    }

    function findModel(catalog, provider, model) {
      if (!catalog || !Array.isArray(catalog.groups)) return null
      for (var i = 0; i < catalog.groups.length; i++) {
        var g = catalog.groups[i]
        if (g.provider !== provider) continue
        for (var j = 0; j < g.models.length; j++) {
          if (g.models[j].id === model) return g.models[j]
        }
      }
      return null
    }

    function effortOptions(catalog, role) {
      if (!role || !role.provider || role.provider === 'inherit') {
        return { list: [{ id: 'default', name: '默认档位（跟随模型默认）' }].concat(COMMON_EFFORTS.map(function (e) { return { id: e, name: e } })), hint: '跟随主会话模型时，只有选中的档位与当前模型匹配才会生效。' }
      }
      var m = findModel(catalog, role.provider, role.model)
      if (!m) return { list: [{ id: 'default', name: '默认档位' }], hint: '当前模型不在实时目录中（可能是网关自定义模型），可保留默认档位。' }
      if (m.effortsDeclared) {
        var list = [{ id: 'default', name: '默认档位' + (m.defaultEffort ? '（' + m.defaultEffort + '）' : '') }].concat(m.efforts)
        return { list: list, hint: '该模型声明支持 ' + m.efforts.length + ' 个档位。' }
      }
      return {
        list: [{ id: 'default', name: '默认档位（推荐）' }].concat(COMMON_EFFORTS.map(function (e) { return { id: e, name: e } })),
        hint: '该模型未声明档位清单，建议用默认档位；如需指定可自选，网关不支持会报错。',
      }
    }

    function Panel() {
      const [state, setState] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [dirty, setDirty] = React.useState(false)
      const [loading, setLoading] = React.useState(true)
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')

      React.useEffect(function () {
        let alive = true
        fetchJson(PANEL_URL).then(function (data) {
          if (!alive) return
          if (data && data.ok && data.state) {
            setState(data.state)
            setDraft(JSON.parse(JSON.stringify(data.state.roles)))
            setError('')
          } else {
            setError((data && data.error) || '读取角色配置失败')
          }
          setLoading(false)
        }).catch(function (e) {
          if (!alive) return
          setError(String(e && e.message ? e.message : e))
          setLoading(false)
        })
        return function () { alive = false }
      }, [])

      function updateRole(key, patch) {
        const next = JSON.parse(JSON.stringify(draft))
        next[key] = Object.assign({}, next[key], patch)
        setDraft(next)
        setDirty(true)
        setNotice('')
      }

      function onModelChange(key, val) {
        if (val === 'inherit') {
          updateRole(key, { provider: 'inherit', model: '' })
          return
        }
        const idx = val.indexOf(SEP)
        const provider = idx >= 0 ? val.slice(0, idx) : val
        const model = idx >= 0 ? val.slice(idx + SEP.length) : ''
        const m = findModel(state && state.catalog, provider, model)
        let effort = draft[key].reasoningEffort
        if (m && m.effortsDeclared && effort !== 'default') {
          const ok = m.efforts.some(function (e) { return e.id === effort })
          if (!ok) effort = 'default'
        }
        updateRole(key, { provider: provider, model: model, reasoningEffort: effort })
      }

      function save() {
        if (saving) return
        setSaving(true)
        setError('')
        setNotice('')
        fetchJson(PANEL_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'save', roles: draft }),
        }).then(function (data) {
          setSaving(false)
          if (data && data.ok && data.state) {
            setState(data.state)
            setDraft(JSON.parse(JSON.stringify(data.state.roles)))
            setDirty(false)
            setNotice(data.notice || '已保存')
          } else {
            setError((data && data.error) || '保存失败')
            if (data && data.state) setState(data.state)
          }
        }).catch(function (e) {
          setSaving(false)
          setError(String(e && e.message ? e.message : e))
        })
      }

      function reloadCatalog() {
        if (loading) return
        setLoading(true)
        fetchJson(PANEL_URL + '?refresh=1').then(function (data) {
          setLoading(false)
          if (data && data.ok && data.state) {
            setState(data.state)
            if (!dirty) setDraft(JSON.parse(JSON.stringify(data.state.roles)))
            setNotice('模型列表已刷新')
          } else {
            setError((data && data.error) || '刷新模型列表失败')
          }
        }).catch(function (e) {
          setLoading(false)
          setError(String(e && e.message ? e.message : e))
        })
      }

      const catalog = (state && state.catalog) || { ok: false, groups: [] }
      const roleDefs = (state && state.roleDefs) || [
        { key: 'plan', label: '计划', toolName: 'subagent_plan', summary: '核实需求与现状、拆解批次与验收标准' },
        { key: 'exec', label: '执行', toolName: 'subagent_exec', summary: '实现改动并自跑验证' },
        { key: 'verify', label: '验收', toolName: 'subagent_verify', summary: '独立运行构建与测试、核对验收标准' },
        { key: 'reverse', label: '反向验收', toolName: 'subagent_reverse', summary: '试图推翻结论、攻击参数边界并给最小复现' },
      ]

      return h('div', { className: 'rs-panel' },
        h('div', { className: 'rs-head' }, '编排模式'),
        h('div', { className: 'rs-desc' }, '给「编排模式」的计划 / 执行 / 验收 / 反向验收子 agent 指定模型与推理档位。保存后下一次派活立即生效，不需要重启或新建会话；不影响已在运行的子 agent。'),
        loading && !draft ? h('div', null, '正在加载模型目录与当前配置…') : null,
        error ? h('div', { className: 'rs-err' }, error) : null,
        draft ? roleDefs.map(function (def) {
          const role = draft[def.key] || { provider: 'inherit', model: '', reasoningEffort: 'default' }
          const eo = effortOptions(catalog, role)
          return h('div', { key: def.key, className: 'rs-card' },
            h('div', { className: 'rs-card-head' },
              h('span', { className: 'rs-title' }, def.label),
              h('span', { className: 'rs-tool' }, def.toolName)
            ),
            h('div', { className: 'rs-summary' }, def.summary),
            h('div', { className: 'rs-grid' },
              h('div', null,
                h('label', { className: 'rs-label' }, '模型'),
                h('select', {
                  className: 'rs-select',
                  value: modelValue(role),
                  onChange: function (ev) { onModelChange(def.key, ev.target.value) },
                },
                  h('option', { value: 'inherit' }, '跟随主会话模型'),
                  (catalog.groups || []).map(function (g) {
                    return h('optgroup', { key: g.provider, label: g.label + ' · ' + g.provider },
                      g.models.map(function (m) {
                        return h('option', { key: g.provider + SEP + m.id, value: g.provider + SEP + m.id }, m.name + ' (' + m.id + ')')
                      })
                    )
                  })
                )
              ),
              h('div', null,
                h('label', { className: 'rs-label' }, '推理档位'),
                h('select', {
                  className: 'rs-select',
                  value: role.reasoningEffort || 'default',
                  onChange: function (ev) { updateRole(def.key, { reasoningEffort: ev.target.value }) },
                },
                  eo.list.map(function (e) { return h('option', { key: e.id, value: e.id }, e.name === e.id ? e.id : e.name + (e.name !== e.id ? '' : '')) })
                ),
                h('div', { className: 'rs-note' }, eo.hint)
              )
            )
          )
        }) : null,
        notice ? h('div', { className: 'rs-ok rs-note' }, notice) : null,
        h('div', { className: 'rs-actions' },
          h('button', { className: 'rs-btn rs-btn-primary', disabled: !draft || saving || !dirty, onClick: save }, saving ? '保存中…' : (dirty ? '保存（有未保存更改）' : '已保存')),
          h('button', { className: 'rs-btn', disabled: loading || saving, onClick: reloadCatalog }, loading ? '刷新中…' : '刷新模型列表'),
          state && state.updatedAt ? h('span', { className: 'rs-note' }, '上次保存：' + new Date(state.updatedAt).toLocaleString()) : null
        )
      )
    }

    class PanelWithBoundary extends React.Component {
      constructor(props) { super(props); this.state = { failed: null } }
      static getDerivedStateFromError(err) { return { failed: String(err && err.message ? err.message : err) } }
      render() {
        if (this.state.failed) return h('div', { className: 'rs-panel' }, '编排模式面板渲染出错：' + this.state.failed)
        return h(Panel)
      }
    }

    function apply(ctx) {
      ctx.effect(installStyles, 'dsh-role-subagents: settings styles')
      try {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({
            name: 'settings.section',
            id: SECTION_ID,
            order: 151,
            label: () => '编排模式',
          }, PanelWithBoundary)
        )
      } catch (failure) {
        if (typeof console !== 'undefined') console.warn('[dsh-role-subagents] 设置面板注册失败：', failure)
      }
    }

    exports.name = 'dsh-role-subagents-client'
    exports.inject = ['slots']
    exports.apply = apply
    return module.exports
  },
})
