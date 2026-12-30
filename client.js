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
      '.rs-tabs { display: inline-flex; gap: 4px; padding: 3px; margin-bottom: 16px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; flex-wrap: wrap; }',
      '.rs-tab { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); padding: 6px 14px; border-radius: 6px; font-size: 13px; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: background-color 160ms cubic-bezier(0.23, 1, 0.32, 1), color 160ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1); }',
      '@media (hover: hover) and (pointer: fine) { .rs-tab:hover { color: var(--dsw-alias-label-primary); } }',
      '.rs-tab:active { transform: scale(0.98); }',
      '.rs-tab-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.10); font-weight: 600; }',
      '.rs-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.rs-dirty-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-brand-primary); display: inline-block; flex-shrink: 0; }',
      '.rs-doc-section { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; }',
      '.rs-doc-title { font-weight: 600; font-size: 13.5px; margin: 0 0 8px; color: var(--dsw-alias-label-primary); }',
      '.rs-doc-p { margin: 0 0 8px; color: var(--dsw-alias-label-secondary); line-height: 1.65; }',
      '.rs-doc-p-last { margin: 0; color: var(--dsw-alias-label-secondary); line-height: 1.65; }',
      '.rs-doc-ul { margin: 0; padding-left: 18px; color: var(--dsw-alias-label-secondary); line-height: 1.7; }',
      '.rs-kbd { font-family: monospace; font-size: 12px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 4px; padding: 1px 5px; color: var(--dsw-alias-label-primary); }',
      '.rs-eg-box { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; padding: 9px 11px; margin-bottom: 8px; }',
      '.rs-eg-text { color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.6; white-space: pre-wrap; }',
      '.rs-copy-btn { flex-shrink: 0; font-size: 12px; padding: 3px 9px; border-radius: 5px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); cursor: pointer; transition: color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1); }',
      '@media (prefers-reduced-motion: reduce) { .rs-tab, .rs-copy-btn { transition: none; } }',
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
        if (g.provider !== provider || !Array.isArray(g.models)) continue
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


    const PANEL_TABS = [
      { id: 'settings', label: '模型设置' },
      { id: 'modes', label: '模式说明' },
      { id: 'guide', label: '如何使用' },
    ]

    const GUIDE_EXAMPLES = [
      { id: 'ex-default', title: '日常代码改动（默认按需正向验收）', text: '帮我把 <文件或模块> 的 <行为> 改一下（要求：负数抛错、默认上限 100），改完按编排模式验收。' },
      { id: 'ex-reverse', title: '明确要求反向验收', text: '这次改动请专门做一次反向验收，重点砸参数边界、异常输入和副作用（比如被拒调用必须零子进程）。' },
      { id: 'ex-verify', title: '明确只做正向条款验收（不加额外测试）', text: '这次只按下面这几条验收条款做正向验收（mode: verify），不要做任何条款外测试：1) ... 2) ...' },
      { id: 'ex-inherit', title: '临时指定某角色模型/档位（去「模型设置」改并保存）', text: '长期改：切到「模型设置」页签 → 对应角色下拉选模型与推理档位 → 点「保存」（下一次派活立即生效，无需重启）。临时单次要求可直接在对话里说明。' },
    ]

    function docSection(h, title, children) {
      return h('div', { className: 'rs-doc-section' }, h('div', { className: 'rs-doc-title' }, title), children)
    }
    function kbd(h, text) {
      return h('span', { className: 'rs-kbd' }, text)
    }

    function renderModesTab(h) {
      return [
        docSection(h, '三种角色分工', [
          h('ul', { className: 'rs-doc-ul' }, [
            h('li', { key: 'r1' }, [h('strong', null, '计划 '), h('code', { className: 'rs-kbd' }, 'subagent_plan'), '：核实代码与现状、定不变量，把任务切成互不冲突、可独立验证的小块。']),
            h('li', { key: 'r2' }, [h('strong', null, '执行 '), h('code', { className: 'rs-kbd' }, 'subagent_exec'), '：在指定文件范围内小步改、每步立即验证；只在设置页给它配模型与档位，派活时不接受模型参数。']),
            h('li', { key: 'r3' }, [h('strong', null, '验收 '), h('code', { className: 'rs-kbd' }, 'subagent_verify'), '：独立子代理验收，正向条款验收与反向证伪两种模式共用同一张「验收」模型设置卡。']),
          ]),
        ]),
        docSection(h, '验收的两种模式（mode）', [
          h('p', { className: 'rs-doc-p' }, [h('strong', null, '正向验收 '), h('code', { className: 'rs-kbd' }, 'mode: "verify"'), '：严格对照你给出的封闭验收条款逐项跑检查；条款之外的问题只记入 RISKS 备注、不判 FAIL（不自行加码）。']),
          h('p', { className: 'rs-doc-p-last' }, [h('strong', null, '反向验收 '), h('code', { className: 'rs-kbd' }, 'mode: "reverse"'), '：专门试图推翻结论——把验收点当成要证伪的命题去砸，攻击参数/契约边界、带正向对照（防止“全拒绝误判”）、核查副作用（被拒绝调用必须零子代理、被测文件零篡改），用最小复现命令证明缺陷。']),
        ]),
        docSection(h, '默认派活规则（主会话怎么选 mode）', [
          h('ul', { className: 'rs-doc-ul' }, [
            h('li', { key: 'm1' }, [h('strong', null, '常规代码改动默认按需走正向'), '：小改动自验通过可直接采信；需要独立验收时默认传 ', h('code', { className: 'rs-kbd' }, 'mode: "verify"'), '（封闭条款快验）。涉及安全/权限/破坏性数据或共享协议契约、用户点名反向验收、或正反结论反复争议时才用 ', h('code', { className: 'rs-kbd' }, 'mode: "reverse"'), '，并给出 ', h('strong', null, '3-5 条可证伪命题'), '。']),
            h('li', { key: 'm2' }, [h('strong', null, '同步派活不轮询'), '：subagent_plan / subagent_exec / subagent_verify 都是同步阻塞调用，跑完直接把最终报告作为工具结果返回；主会话不再调用 wait_agent 轮询，也不再被中途进度消息反复唤醒（瞬时网络/网关 400/连接重置会在工具内自动退避重试最多 2 次）。']),
            h('li', { key: 'm3' }, [h('strong', null, '统一输出格式'), '：两种模式首行都严格输出 ', h('code', { className: 'rs-kbd' }, 'VERDICT: PASS / FAIL / BLOCKED'), '。反向模式下 PASS = 在已测命题范围内没被推翻；FAIL = 抓到反例缺陷（附最小复现命令）。']),
          ]),
        ]),
        docSection(h, '谁决定跑哪种模式、模型配置管什么', [
          h('ul', { className: 'rs-doc-ul' }, [
            h('li', { key: 'w1' }, '默认由主会话按上面的规则决定；老大你随时可以一句话指定（“这次必须做反向验收”或“只按这几条正向验收”）。'),
            h('li', { key: 'w2' }, '本页「模型设置」里的模型与推理档位只决定子代理用什么模型跑，正反两种验收模式共用「验收」这张卡。'),
            h('li', { key: 'w3' }, '编排模式主会话不能直接使用任何工作工具（read/grep/glob/write/edit/apply_patch/pwsh/web_search/CUA 等均硬禁并从工具目录隐藏），查证走 subagent_plan、实现走 subagent_exec、验收走 subagent_verify，全部同步阻塞返回 STATUS/FILES 或 VERDICT 回执；根工具目录按严格白名单只保留角色三工具/memory/todo/ask/skill。普通 subagent / workflow / ralph / wait_agent / create_goal 也禁用。守卫按实时预设判定：切到极简等其它模式会自动解除白名单并撤掉旧掩码，不会误锁；只有实时预设为编排模式且三个角色工具确实可用时才严格生效。其它非编排预设不受本页影响；三个内部角色预设在预设下拉框里隐藏是刻意设计。'),
            h('li', { key: 'w5' }, '任务预算：每片硬预算默认 计划约 12 分钟 / 执行约 20 分钟 / 验收约 12 分钟，到点工具会终止并保留已落盘改动；worker 契约同时给约 75% 软目标（~25 次工具调用），到点先汇报完成/未完成/卡点；根提示词限制单目标约 8 片、2 次聚焦重试、3 轮修复后必须停下报告，不无限派 worker。'),
          ]),
        ]),
      ]
    }

    function renderGuideTab(h, copiedKey, onCopy) {
      return [
        docSection(h, '三步上手', [
          h('ul', { className: 'rs-doc-ul' }, [
            h('li', { key: 'g1' }, [h('strong', null, '第 1 步：选预设开新会话'), '——新建任务时预设选「编排模式」（旧名「分解委派模式」）。主提示词规则改动只对之后新开的会话生效。']),
            h('li', { key: 'g2' }, [h('strong', null, '第 2 步：配角色模型与档位'), '——在「模型设置」页签给计划 / 执行 / 验收分别选模型和推理档位（也可以选「跟随主会话模型」），点底部「保存」。']),
            h('li', { key: 'g3' }, [h('strong', null, '第 3 步：直接说需求'), '——保存后下一次派活立即按新模型和档位执行，不用重启 DSH、不用重开会话；已在运行的子代理不受影响。']),
          ]),
        ]),
        docSection(h, '直接可复制的话术示例', [
          ...GUIDE_EXAMPLES.map((ex) => h('div', { key: ex.id },
            h('div', { className: 'rs-note', style: { marginBottom: '4px', marginTop: '4px', fontWeight: 600 } }, ex.title),
            h('div', { className: 'rs-eg-box' },
              h('div', { className: 'rs-eg-text' }, ex.text),
              h('button', { type: 'button', className: 'rs-copy-btn', onClick: function () { onCopy(ex.id, ex.text) } }, copiedKey === ex.id ? '已复制' : '复制')
            )
          )),
        ]),
        docSection(h, '模型与档位搭配怎么理解', [
          h('ul', { className: 'rs-doc-ul' }, [
            h('li', { key: 'k1' }, [h('strong', null, '跟随主会话模型 + 默认档位'), '：模型与档位都跟随当前主会话。']),
            h('li', { key: 'k2' }, [h('strong', null, '跟随主会话模型 + 指定档位'), '：模型跟随主会话，档位用你指定的档位（需该模型支持此档位）。']),
            h('li', { key: 'k3' }, [h('strong', null, '指定具体模型 + 默认档位'), '：用所选模型的默认推理档位；指定模型 + 具体档位则用所选模型与该档位。']),
          ]),
        ]),
        docSection(h, '常见疑问', [
          h('ul', { className: 'rs-doc-ul' }, [
            h('li', { key: 'q1' }, '想让主会话“每次都反向验收”？直接在对话里说：“后续所有验收一律传 mode: reverse”。'),
            h('li', { key: 'q2' }, '页签上的小圆点：「模型设置」页签旁边出现小圆点说明有改动还没点保存，切到其它页签查看说明也不会丢草稿。'),
            h('li', { key: 'q4' }, '子代理回执里 STATUS: blocked/failed 或 VERDICT: FAIL 会直接标为未完成（文件改动仍保留在磁盘上，便于只针对缺口派小切片）；网关 400/网络抖动已在工具内自动退避重试最多 2 次，不用手动重派。'),
          ]),
        ]),
      ]
    }

    function Panel() {
      const [state, setState] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [dirty, setDirty] = React.useState(false)
      const [loading, setLoading] = React.useState(true)
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [activeTab, setActiveTab] = React.useState('settings')
      const [copiedKey, setCopiedKey] = React.useState(null)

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

      const catalog = (state && state.catalog) || { ok: false, groups: [] }
      const roleDefs = (state && state.roleDefs) || [
        { key: 'plan', label: '计划', toolName: 'subagent_plan', summary: '核实需求与现状、拆解批次与验收标准' },
        { key: 'exec', label: '执行', toolName: 'subagent_exec', summary: '实现改动并自跑验证' },
        { key: 'verify', label: '验收', toolName: 'subagent_verify', summary: '独立运行构建与测试、核对验收标准' },
      ]

      function sharedCandidates(source) {
        const result = []
        if (!catalog || !catalog.ok || !Array.isArray(catalog.groups)) return result
        const seen = []
        catalog.groups.forEach(function (g) {
          if (!g || !g.provider || !Array.isArray(g.models) || seen.indexOf(g.provider) >= 0) return
          seen.push(g.provider)
          const models = {}
          const complete = roleDefs.every(function (def) {
            const role = source && source[def.key]
            if (!role || !role.provider || role.provider === 'inherit' || !role.model) return false
            models[def.key] = findModel(catalog, g.provider, role.model)
            return !!models[def.key]
          })
          if (complete) result.push({ provider: g.provider, label: g.label || g.provider, models: models })
        })
        return result
      }

      function applySharedProvider(provider) {
        const members = roleDefs.map(function (def) {
          return { def: def, role: draft && draft[def.key] }
        })
        if (members.some(function (member) {
          return !member.role || !member.role.provider || member.role.provider === 'inherit' || !member.role.model
        })) return
        const target = sharedCandidates(draft).find(function (candidate) { return candidate.provider === provider })
        if (!target) return
        const changed = members.filter(function (member) { return member.role.provider !== target.provider })
        const needsReset = members.filter(function (member) {
          const model = target.models[member.def.key]
          const effort = member.role.reasoningEffort || 'default'
          return model.effortsDeclared && effort !== 'default' && !model.efforts.some(function (e) { return e.id === effort })
        })
        if (!changed.length && !needsReset.length) return
        if (needsReset.length) {
          const message = '以下固定档位在 ' + (target.label || target.provider) + ' 的模型清单中未列出：' + needsReset.map(function (member) { return member.def.label + ' ' + member.role.reasoningEffort }).join('、') + '。切换后会重置为默认档位。继续切换？'
          const confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(message) : false
          if (!confirmed) return
        }
        const next = JSON.parse(JSON.stringify(draft))
        members.forEach(function (member) {
          next[member.def.key].provider = target.provider
          if (needsReset.some(function (reset) { return reset.def.key === member.def.key })) next[member.def.key].reasoningEffort = 'default'
        })
        setDraft(next)
        setDirty(true)
        setNotice('已把 ' + members.map(function (member) { return member.def.label }).join('、') + ' 切到 ' + (target.label || target.provider) + '，点「保存」后生效' + (needsReset.length ? '；' + needsReset.map(function (member) { return member.def.label }).join('、') + ' 档位已重置为默认' : ''))
        setError('')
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

      function onTabKeyDown(ev, idx) {
        let nextIdx = -1
        if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % PANEL_TABS.length
        else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + PANEL_TABS.length) % PANEL_TABS.length
        else if (ev.key === 'Home') nextIdx = 0
        else if (ev.key === 'End') nextIdx = PANEL_TABS.length - 1
        if (nextIdx === -1) return
        ev.preventDefault()
        setActiveTab(PANEL_TABS[nextIdx].id)
        try { if (typeof document !== 'undefined') { const el = document.getElementById('rs-tab-' + PANEL_TABS[nextIdx].id); if (el) el.focus() } } catch {}
      }

      function copyExample(id, text) {
        setCopiedKey(id)
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).catch(function () {})
          }
        } catch {}
        setTimeout(function () { setCopiedKey(function (cur) { return cur === id ? null : cur }) }, 1600)
      }

      return h('div', { className: 'rs-panel' },
        h('div', { className: 'rs-head' }, '编排模式'),
        h('div', { className: 'rs-desc' }, '配置「编排模式」计划 / 执行 / 验收角色的模型与推理档位；正向验收与反向验收共用「验收」设置。保存后下一次派活立即生效。'),
        h('div', { className: 'rs-tabs', role: 'tablist', 'aria-label': '编排模式面板页签' },
          PANEL_TABS.map(function (tab, idx) {
            const isActive = activeTab === tab.id
            return h('button', {
              key: tab.id, type: 'button', role: 'tab', id: 'rs-tab-' + tab.id,
              'data-tab': tab.id,
              'aria-selected': isActive,
              'aria-controls': 'rs-tabpanel-' + tab.id,
              className: 'rs-tab' + (isActive ? ' rs-tab-active' : ''),
              onClick: function () { setActiveTab(tab.id) },
              onKeyDown: function (ev) { onTabKeyDown(ev, idx) },
            }, tab.label, tab.id === 'settings' && dirty ? h('span', { className: 'rs-dirty-dot', title: '有未保存更改' }) : null)
          })
        ),
        activeTab === 'settings' ? h('div', { role: 'tabpanel', id: 'rs-tabpanel-settings', 'aria-labelledby': 'rs-tab-settings' },
          loading && !draft ? h('div', { className: 'rs-note' }, '正在加载模型目录与当前配置…') : null,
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
                    eo.list.map(function (e) { return h('option', { key: e.id, value: e.id }, e.name) })
                  ),
                  h('div', { className: 'rs-note' }, eo.hint)
                )
              )
            )
          }).concat((function () {
            const members = roleDefs.map(function (def) {
              return { def: def, role: draft[def.key] || { provider: 'inherit', model: '', reasoningEffort: 'default' } }
            })
            const missing = members.filter(function (member) {
              return !member.role.provider || member.role.provider === 'inherit' || !member.role.model
            })
            const candidates = sharedCandidates(draft)
            const counts = {}
            members.forEach(function (member) {
              if (member.role.provider && member.role.provider !== 'inherit') counts[member.role.provider] = (counts[member.role.provider] || 0) + 1
            })
            const providers = Object.keys(counts)
            const currentCandidate = providers.length === 1 ? candidates.find(function (candidate) { return candidate.provider === providers[0] }) : null
            const description = providers.length > 1
              ? '供应商混用：' + providers.map(function (provider) {
                  const candidate = candidates.find(function (item) { return item.provider === provider })
                  return (candidate ? candidate.label : provider) + ' × ' + counts[provider]
                }).join('、')
              : currentCandidate
                ? members.map(function (member) { return member.def.label }).join('、') + ' · 当前供应商 ' + currentCandidate.label
                : '当前供应商 ' + (providers[0] || '尚未设置') + ' 未同时覆盖三个角色当前模型'
            let control
            if (missing.length) control = h('div', { className: 'rs-note' }, missing.map(function (member) { return member.def.label }).join('、') + '需先选择固定供应商和模型，才能统一供应商。')
            else if (!candidates.length) control = h('div', { className: 'rs-note' }, '无共同供应商可同时提供三个角色当前模型；刷新模型列表或调整模型后再试。')
            else {
              control = h('div', { className: 'rs-actions', 'data-shared-provider': 'global' }, candidates.map(function (candidate) {
                const active = !!currentCandidate && candidate.provider === currentCandidate.provider
                return h('button', {
                  key: candidate.provider,
                  type: 'button',
                  className: 'rs-btn' + (active ? ' rs-btn-primary' : ''),
                  'data-shared-provider': candidate.provider,
                  disabled: active,
                  title: '一键把计划、执行、验收三个角色切到 ' + candidate.label + '（' + candidate.provider + '），保留各角色模型',
                  onClick: function () { applySharedProvider(candidate.provider) },
                }, active ? '当前供应商 · ' + candidate.label : '一键统一到 ' + candidate.label)
              }))
            }
            return [h('div', { key: 'shared-provider-global', className: 'rs-card' },
              h('div', { className: 'rs-card-head' }, h('span', { className: 'rs-title' }, '统一供应商'), h('span', { className: 'rs-tool' }, '计划 / 执行 / 验收')),
              h('div', { className: 'rs-summary' }, description), control)]
          })()) : null
        ) : null,
        activeTab === 'modes' ? h('div', { role: 'tabpanel', id: 'rs-tabpanel-modes', 'aria-labelledby': 'rs-tab-modes' }, renderModesTab(h)) : null,
        activeTab === 'guide' ? h('div', { role: 'tabpanel', id: 'rs-tabpanel-guide', 'aria-labelledby': 'rs-tab-guide' }, renderGuideTab(h, copiedKey, copyExample)) : null,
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
    exports.Panel = Panel
    exports.PANEL_TABS = PANEL_TABS
    exports.inject = ['slots']
    exports.apply = apply
    return module.exports
  },
})
