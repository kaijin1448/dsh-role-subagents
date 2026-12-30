import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

// Minimal faithful React hook harness for Panel's useState + useEffect hooks.
function createHookRuntime() {
  const slots = []
  let cursor = 0
  let pendingEffects = []
  const createElement = (type, props, ...children) => ({
    type,
    props: {
      ...(props || {}),
      children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true),
    },
  })
  const reactShim = {
    createElement,
    useState(initial) {
      const i = cursor++
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
      const setState = (next) => {
        slots[i] = typeof next === 'function' ? next(slots[i]) : next
      }
      return [slots[i], setState]
    },
    useEffect(fn, deps) {
      const i = cursor++
      const prev = slots[i]
      const changed = !prev || !deps || deps.some((d, idx) => !Object.is(d, prev.deps[idx]))
      slots[i] = { deps: deps || null }
      if (changed) pendingEffects.push(fn)
    },
    Component: class {},
  }
  function render(Component) {
    cursor = 0
    pendingEffects = []
    const tree = Component()
    const effects = pendingEffects.splice(0)
    for (const fn of effects) fn()
    return tree
  }
  return { reactShim, render }
}

function loadPanelModule(reactShim, fetchImpl, windowOverrides = {}) {
  const code = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let loadedFactory = null
  const sandbox = {
    window: Object.assign({ __ModuleLoader__: { load(def) { loadedFactory = def.factory } } }, windowOverrides),
    console,
    setTimeout,
    clearTimeout,
    fetch: fetchImpl,
    Promise,
    JSON,
    Object,
    Array,
    String,
    Number,
    Math,
    Date,
  }
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })
  assert.equal(typeof loadedFactory, 'function', 'client.js registers a ModuleLoader factory')
  const mod = loadedFactory((id) => (id === 'react' ? reactShim : {}))
  assert.equal(typeof mod.Panel, 'function', 'client.js exports Panel for behavior tests')
  return mod
}

function walk(node, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const x of node) walk(x, out); return out }
  out.push(node)
  if (node.props && Array.isArray(node.props.children)) for (const c of node.props.children) walk(c, out)
  return out
}
function textOf(node) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node.props && node.props.children) return node.props.children.map(textOf).join('')
  return ''
}

const fixture = {
  ok: true,
  state: {
    roles: {
      plan: { provider: 'inherit', model: '', reasoningEffort: 'default' },
      exec: { provider: 'inherit', model: '', reasoningEffort: 'default' },
      verify: { provider: 'inherit', model: '', reasoningEffort: 'default' },
    },
    roleDefs: [
      { key: 'plan', label: '计划', toolName: 'subagent_plan', summary: '核实与拆解' },
      { key: 'exec', label: '执行', toolName: 'subagent_exec', summary: '实现与自验' },
      { key: 'verify', label: '验收', toolName: 'subagent_verify', summary: '正向与反向验收共用' },
    ],
    catalog: { ok: true, groups: [{ provider: 'example-provider', label: 'Example', models: [{ id: 'example-model', name: 'Example Model', effortsDeclared: true, efforts: [{ id: 'low', name: 'low' }, { id: 'high', name: 'high' }], defaultEffort: 'low' }] }] },
    updatedAt: '2026-12-25T00:00:00.000Z',
  },
}

const fetchImpl = () => Promise.resolve({ json: () => Promise.resolve(fixture) })
const { reactShim, render } = createHookRuntime()
const mod = loadPanelModule(reactShim, fetchImpl)

// Flush initial fetch + useEffect async state update
await new Promise((r) => setTimeout(r, 20))
let tree = render(mod.Panel)
await new Promise((r) => setTimeout(r, 20))
tree = render(mod.Panel)

const tabs = walk(tree).filter((n) => n.props && n.props.role === 'tab')
assert.equal(tabs.length, 3, 'panel renders 3 role="tab" buttons')
assert.deepEqual(tabs.map((t) => textOf(t.props.children).trim().replace('●', '').trim()), ['模型设置', '模式说明', '如何使用'])
assert.equal(tabs[0].props['aria-selected'], true, '模型设置 is default selected tab')
assert.equal(walk(tree).filter((n) => n.type === 'select').length, 6, 'default tab renders 3 roles x 2 select dropdowns')

// Switch to 模式说明 tab via onClick
tabs[1].props.onClick()
tree = render(mod.Panel)
let tabsAfter = walk(tree).filter((n) => n.props && n.props.role === 'tab')
assert.equal(tabsAfter[1].props['aria-selected'], true, '模式说明 becomes selected after click')
const modesText = textOf(tree)
assert.ok(modesText.includes('正向验收') && modesText.includes('反向验收'), '模式说明 tab explains both modes')
assert.ok(modesText.includes('3-5'), '模式说明 explains the 3-5 falsifiable propositions default rule')
assert.equal(walk(tree).filter((n) => n.type === 'select').length, 0, '模式说明 tab does not render model dropdowns')
// Persistent save bar still visible on non-settings tabs
assert.ok(modesText.includes('刷新模型列表') || modesText.includes('保存'), 'save/actions bar remains reachable across tabs')

// Switch to 如何使用 tab via keyboard ArrowRight from 模式说明
tabsAfter[1].props.onKeyDown({ key: 'ArrowRight', preventDefault() {} })
tree = render(mod.Panel)
tabsAfter = walk(tree).filter((n) => n.props && n.props.role === 'tab')
assert.equal(tabsAfter[2].props['aria-selected'], true, 'ArrowRight keyboard navigation moves to 如何使用 tab')
const guideText = textOf(tree)
assert.ok(guideText.includes('复制') || guideText.includes('subagent_verify') || guideText.includes('反向验收'), '如何使用 tab includes concrete usage examples')

// Dirty indicator: go back to 模型设置 and change a select -> dirty badge shows on 模型设置 even when viewing 模式说明
tabsAfter[0].props.onClick()
tree = render(mod.Panel)
const firstSelect = walk(tree).find((n) => n.type === 'select')
firstSelect.props.onChange({ target: { value: 'example-provider::example-model' } })
tree = render(mod.Panel)
assert.ok(walk(tree).some((n) => n.props && n.props.className === 'rs-dirty-dot'), 'unsaved-changes dot appears after editing model')

// Switch to 模式说明 while dirty -> dot remains on 模型设置 tab
tree = render(mod.Panel)
walk(tree).filter((n) => n.props && n.props.role === 'tab')[1].props.onClick()
tree = render(mod.Panel)
assert.ok(walk(tree).some((n) => n.props && n.props.className === 'rs-dirty-dot'), 'dirty dot stays visible while viewing another tab')

const roleDefs = [
  { key: 'plan', label: '计划', toolName: 'plan', summary: '计划' },
  { key: 'exec', label: '执行', toolName: 'exec', summary: '执行' },
  { key: 'verify', label: '验收', toolName: 'verify', summary: '验收' },
]
const sharedCatalog = {
  ok: true,
  groups: [
    { provider: 'example-provider', label: 'Example', models: [{ id: 'main-model', effortsDeclared: true, efforts: [{ id: 'low' }, { id: 'high' }] }] },
    { provider: 'second-provider', label: 'Second', models: [{ id: 'main-model', effortsDeclared: true, efforts: [{ id: 'low' }] }] },
    { provider: 'third-provider', label: 'Third', models: [{ id: 'main-model', effortsDeclared: false }] },
    { provider: 'third-provider', label: 'Third duplicate', models: [{ id: 'main-model', effortsDeclared: true, efforts: [{ id: 'low' }] }] },
    { provider: 'other-provider', label: 'Other', models: [{ id: 'other-model' }] },
  ],
}
function makeSharedFixture(roles, catalog = sharedCatalog) {
  return { ok: true, state: { roles, roleDefs, catalog, updatedAt: '' } }
}
function role(provider = 'inherit', model = '', reasoningEffort = 'default') {
  return { provider, model, reasoningEffort }
}
async function mountSharedPanel(payload, confirm = () => true, fetchCalls = []) {
  const { reactShim: sharedReact, render: renderShared } = createHookRuntime()
  const sharedMod = loadPanelModule(sharedReact, (url, opts) => {
    fetchCalls.push({ url, opts })
    const body = opts && opts.body ? JSON.parse(opts.body) : null
    const response = body ? makeSharedFixture(body.roles, payload.state.catalog) : payload
    return Promise.resolve({ json: () => Promise.resolve(response) })
  }, { confirm })
  await new Promise((r) => setTimeout(r, 10))
  let sharedTree = renderShared(sharedMod.Panel)
  await new Promise((r) => setTimeout(r, 10))
  sharedTree = renderShared(sharedMod.Panel)
  return { render: renderShared, Panel: sharedMod.Panel, get tree() { return sharedTree }, refresh() { sharedTree = renderShared(sharedMod.Panel); return sharedTree } }
}
function sharedCard(tree) {
  return walk(tree).find((n) => n.props.className === 'rs-card' && textOf(n).startsWith('统一供应商'))
}
function sharedButtons(tree) { return walk(tree).filter((n) => n.type === 'button' && n.props && n.props['data-shared-provider'] && n.props['data-shared-provider'] !== 'global') }
function sharedButton(tree, provider) { return sharedButtons(tree).find((n) => n.props['data-shared-provider'] === provider) }
function roleValues(tree) {
  return walk(tree).filter((n) => n.type === 'select' && n.props['data-shared-provider'] === undefined).map((n) => n.props.value)
}

const mixedRoles = {
  plan: role('example-provider', 'main-model', 'high'),
  exec: role('second-provider', 'code-model', 'low'),
  verify: role('other-provider', 'other-model', 'high'),
}
const mixedCatalog = {
  ok: true,
  groups: [
    ...sharedCatalog.groups,
    { provider: 'second-provider', label: 'Second', models: [{ id: 'code-model' }, { id: 'Other-Model' }] },
    { provider: 'third-provider', label: 'Third', models: [{ id: 'code-model' }, { id: 'other-model' }] },
    { provider: 'limited', label: 'Limited', models: [
      { id: 'main-model', effortsDeclared: true, efforts: [{ id: 'low' }] },
      { id: 'code-model', effortsDeclared: true, efforts: [{ id: 'low' }] },
      { id: 'other-model', effortsDeclared: true, efforts: [{ id: 'high' }] },
    ] },
  ],
}

// Three different models: offer only providers covering all exact IDs, even across duplicate catalog entries.
{
  const payload = makeSharedFixture(mixedRoles, mixedCatalog)
  const calls = []
  const app = await mountSharedPanel(payload, () => assert.fail('undeclared efforts should be retained'), calls)
  let tree = app.tree
  assert.ok(sharedButtons(tree).length > 0, 'different model IDs must still expose a global provider switch')
  assert.equal(walk(tree).filter((n) => n.type === 'select').length, 6)
  assert.match(textOf(sharedCard(tree)), /供应商混用/)
  assert.deepEqual(sharedButtons(tree).map((b) => b.props['data-shared-provider']).sort(), ['limited', 'third-provider'], 'only providers covering all three models are offered; no partial provider')
  sharedButton(tree, 'third-provider').props.onClick()
  tree = app.refresh()
  assert.equal(sharedButton(tree, 'third-provider').props.disabled, true)
  assert.ok(textOf(sharedCard(tree)).includes('当前供应商 · Third'))
  assert.equal(sharedButton(tree, 'limited').props.disabled, false, 'other candidates stay one click away')
  assert.deepEqual(roleValues(tree), ['third-provider::main-model', 'high', 'third-provider::code-model', 'low', 'third-provider::other-model', 'high'])
  assert.ok(walk(tree).some((n) => n.props && n.props.className === 'rs-dirty-dot'))
  assert.ok(textOf(tree).includes('保存（有未保存更改）'))
  assert.ok(textOf(tree).includes('已把 计划、执行、验收 切到 Third'))
  assert.equal(calls.some((c) => c.opts.method === 'POST'), false)
  await walk(tree).find((n) => n.type === 'button' && textOf(n).includes('保存（有未保存更改）')).props.onClick()
  await new Promise((r) => setTimeout(r, 10))
  const posts = calls.filter((c) => c.opts.method === 'POST')
  assert.equal(posts.length, 1)
  assert.deepEqual(JSON.parse(posts[0].opts.body), { action: 'save', roles: {
    plan: role('third-provider', 'main-model', 'high'),
    exec: role('third-provider', 'code-model', 'low'),
    verify: role('third-provider', 'other-model', 'high'),
  } })
  assert.equal(walk(app.refresh()).some((n) => n.props.className === 'rs-dirty-dot'), false)
}

// A single global change also updates a role already using the selected provider.
{
  const payload = makeSharedFixture({ plan: role('example-provider', 'main-model'), exec: role('second-provider', 'main-model'), verify: role('third-provider', 'main-model') })
  const calls = []
  const app = await mountSharedPanel(payload, () => true, calls)
  sharedButton(app.tree, 'third-provider').props.onClick()
  const tree = app.refresh()
  assert.ok(textOf(tree).includes('已把 计划、执行、验收 切到 Third'))
  assert.equal(roleValues(tree).filter((value) => value.startsWith('third-provider::')).length, 3)
  await walk(tree).find((n) => n.type === 'button' && textOf(n).includes('保存（有未保存更改）')).props.onClick()
  await new Promise((r) => setTimeout(r, 10))
  const post = JSON.parse(calls.find((c) => c.opts && c.opts.method === 'POST').opts.body)
  assert.equal(post.roles.plan.provider, 'third-provider')
  assert.equal(post.roles.exec.provider, 'third-provider')
  assert.equal(post.roles.verify.provider, 'third-provider')
}

// Identical providers show the one global candidate selection.
{
  const app = await mountSharedPanel(makeSharedFixture({ plan: role('example-provider', 'main-model'), exec: role('example-provider', 'main-model'), verify: role('example-provider', 'main-model') }))
  assert.ok(textOf(sharedCard(app.tree)).includes('计划、执行、验收 · 当前供应商 Example'))
  assert.equal(sharedButton(app.tree, 'example-provider').props.disabled, true)
  assert.equal(sharedButtons(app.tree).filter((b) => b.props.disabled).length, 1, 'only the current provider is marked active')
  assert.ok(textOf(sharedCard(app.tree)).includes('当前供应商 · Example'))
}

// A missing model blocks the whole operation, even when the other two roles use the same model.
{
  for (const verify of [role(), role('example-provider', ''), role('inherit', 'main-model')]) {
    const app = await mountSharedPanel(makeSharedFixture({ plan: role('example-provider', 'main-model'), exec: role('second-provider', 'main-model'), verify }))
    assert.equal(sharedButtons(app.tree).length, 0)
    assert.match(textOf(sharedCard(app.tree)), /验收.*选择.*模型/)
  }
}

// Missing joint coverage explains the block; one model edit can unlock the global switch.
{
  const noCommon = { ok: true, groups: [
    { provider: 'example-provider', label: 'Example', models: [{ id: 'main-model' }] },
    { provider: 'second-provider', label: 'Second', models: [{ id: 'main-model' }] },
    { provider: 'third-provider', label: 'Third', models: [{ id: 'main-model' }] },
    { provider: 'other-provider', label: 'Other', models: [{ id: 'other-model' }] },
  ] }
  const split = await mountSharedPanel(makeSharedFixture({ plan: role('example-provider', 'main-model'), exec: role('second-provider', 'main-model'), verify: role('other-provider', 'other-model') }, noCommon))
  assert.match(textOf(sharedCard(split.tree)), /无共同供应商.*刷新模型列表/)
  assert.equal(sharedButtons(split.tree).length, 0)
  const verifyModel = walk(split.tree).filter((n) => n.type === 'select')[4]
  verifyModel.props.onChange({ target: { value: 'third-provider::main-model' } })
  assert.ok(sharedButton(split.refresh(), 'third-provider'))

  const only = { ok: true, groups: [{ provider: 'solo', label: 'Solo', models: [{ id: 'main-model' }] }] }
  const one = await mountSharedPanel(makeSharedFixture({ plan: role('solo', 'main-model'), exec: role('gone', 'main-model'), verify: role('solo', 'main-model') }, only))
  sharedButton(one.tree, 'solo').props.onClick()
  assert.equal(sharedButtons(one.refresh()).length, 1)
  assert.equal(sharedButton(one.tree, 'solo').props.disabled, true)
  assert.ok(textOf(sharedCard(one.tree)).includes('当前供应商 · Solo'))
}

// Incompatible declared efforts are confirmed before mutation. Compatible and undeclared efforts are retained.
{
  let confirmation = ''
  const payload = makeSharedFixture(mixedRoles, mixedCatalog)
  const app = await mountSharedPanel(payload, (msg) => { confirmation = msg; return false })
  const before = roleValues(app.tree)
  sharedButton(app.tree, 'limited').props.onClick()
  assert.ok(confirmation.includes('计划 high'))
  assert.doesNotMatch(confirmation, /执行|验收/)
  const rejectedTree = app.refresh()
  assert.deepEqual(roleValues(rejectedTree), before)
  assert.equal(sharedButton(rejectedTree, 'limited').props.disabled, false, 'cancelled confirmation leaves the button reusable')
  assert.equal(walk(rejectedTree).some((n) => n.props && n.props.className === 'rs-dirty-dot'), false)
  assert.equal(textOf(rejectedTree).includes('已把'), false)
  const accepted = await mountSharedPanel(payload, () => true)
  sharedButton(accepted.tree, 'limited').props.onClick()
  const acceptedTree = accepted.refresh()
  assert.ok(textOf(acceptedTree).includes('档位已重置为默认'))
  assert.deepEqual(roleValues(acceptedTree), ['limited::main-model', 'default', 'limited::code-model', 'low', 'limited::other-model', 'high'])
}

console.log('panel-tabs.test.mjs PASS')
