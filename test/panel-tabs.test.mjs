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

function loadPanelModule(reactShim, fetchImpl) {
  const code = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let loadedFactory = null
  const sandbox = {
    window: { __ModuleLoader__: { load(def) { loadedFactory = def.factory } } },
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

console.log('panel-tabs.test.mjs PASS')
