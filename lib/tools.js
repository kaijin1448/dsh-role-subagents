import path from 'node:path'
import { createStore, defaultDataDir, ROLE_KEYS, ROLE_DEFS } from './store.js'
import { REVERSE_MODE_BRIEF } from './method-prompts.js'

export const name = 'dsh-role-subagent-tools'
export const inject = ['tools', 'subagents']

const DESCRIPTIONS = {
  plan:
    'Delegate a READ-ONLY investigation or planning subtask to a fresh plan-role subagent. SYNCHRONOUS: blocks until it finishes and returns its report ' +
    'directly (never call wait_agent/list_agents). Use it for quick locating/evidence gathering (call chains, docs, file/method facts) OR for a bounded ' +
    'implementation plan on medium/large, cross-module or ambiguous tasks — skip it for clear small tasks you can do or hand straight to subagent_exec. ' +
    'Bounded to one focused pass (~15-20 tool calls); report starts with STATUS: ready|blocked|failed and FILES: none. Hard slice budget ~12 min (soft target ~75%). Model and reasoning effort are chosen on the settings page (编排模式).',
  exec:
    'Delegate an EXECUTION subtask to a fresh execution-role subagent. SYNCHRONOUS: blocks until the worker finishes and returns its structured report ' +
    '(STATUS: ready|blocked|failed, FILES: changed paths, WHAT/VERIFIED/RISK/BLOCKERS) directly — NEVER call wait_agent or poll list_agents. ' +
    'One dispatch = one independently verifiable slice; brief must include exact file scope (or one absolute root dir), invariants, dependency assumptions, ' +
    'closed acceptance checks and a soft time/tool budget with stop-loss (child has zero parent history and cannot be steered mid-run). ' +
    'To run independent slices in parallel, emit multiple subagent_exec calls in ONE assistant response (only when files and invariants do not overlap). ' +
    'Transient upstream/network errors are retried automatically inside this tool with 15s/35s backoff — do NOT re-dispatch a fresh duplicate worker when this call reports transient failure. ' +
    'Hard slice budget ~20 min (soft target ~75%). Model and reasoning effort are chosen on the settings page (编排模式).',
  verify:
    'Delegate an INDEPENDENT VERIFICATION subtask to a fresh verification-role subagent. SYNCHRONOUS: blocks until verification finishes and returns a report whose ' +
    'first line is VERDICT: PASS / FAIL / BLOCKED with evidence — NEVER call wait_agent or poll list_agents. Optional `mode`: omit or "verify" (default: closed acceptance ' +
    'criteria only, cheapest decisive commands, out-of-brief observations under RISKS without causing FAIL — right default for routine code changes); "reverse" (adversarial ' +
    'falsification — reserve for security/permissions/data-corruption/shared wire-contract risks, explicit user request, or disputed verification; condense 3-5 concrete falsifiable propositions in prompt). ' +
    'After one verification round, do not re-run a full verifier for every small fix — re-run the targeted check/original command; re-verify only for security/data-corruption or still-failing criteria. ' +
    'Hard slice budget ~12 min (soft target ~75%). Both modes read model and reasoning effort from the「验收」card on the settings page (编排模式).',
}

// Per-role wall-clock budgets (hard caps enforced by the role tool; soft targets ~75% are in the worker contract).
export const ROLE_BUDGET_DEFAULTS_MS = Object.freeze({
  plan: 12 * 60 * 1000,
  exec: 20 * 60 * 1000,
  verify: 12 * 60 * 1000,
})

// Per-role child delivery contract: counteracts host plugins that otherwise make fresh children
// chase Timeline tree/task IDs, call ctx_resume on a brand-new session, or spam progress messages
// that wake a synchronously blocked parent. Also injects router-kit-t style receipt & budget rules.
export function buildWorkerExecutionContract(key, budgetMs) {
  const resolvedBudget = Number.isFinite(budgetMs) && budgetMs > 0 ? budgetMs : ROLE_BUDGET_DEFAULTS_MS[key] || ROLE_BUDGET_DEFAULTS_MS.exec
  const budgetMinutes = Math.max(1, Math.round(resolvedBudget / 60000))
  const softMinutes = Math.max(1, Math.round((resolvedBudget / 60000) * 0.75))
  const receipt = key === 'verify'
    ? `[RECEIPT FORMAT — verifier]
Your VERY FIRST line must be exactly "VERDICT: PASS", "VERDICT: FAIL" or "VERDICT: BLOCKED" (nothing before it; no markdown/bold/title). Below it give per-criterion results, exact commands run, minimal repro evidence for any FAIL, and put out-of-brief observations under RISKS. Judge ONLY against the closed clauses in this brief; do not add extra criteria or invent out-of-brief tests (unless a reverse-verification brief is present). On FAIL do not rewrite business source files — report root causes and fix directions.`
    : `[RECEIPT FORMAT — first lines of your final message]
STATUS: ready | blocked | failed
FILES: <absolute paths of files you actually modified, comma-separated; write none if none>
Then: WHAT (done/changed), VERIFIED (exact commands + outcomes), RISK/assumptions, BLOCKERS (if blocked/failed: exact error and what remains). Keep it concise; evidence stays in commands/disk, never paste whole logs or diffs.`
  return `[EXECUTION CONTRACT — read before acting]
- You are a brand-new fresh child session with the complete brief below. Do NOT call mcp__context-mode__ctx_resume.
- This task does NOT use Timeline task trees. Ignore any "Shared task planning" / Timeline tree or task ID instructions: never ask the parent for tree/task IDs.
- Your parent is blocked synchronously awaiting your final answer. Do NOT call send_message to report progress or milestones and do NOT call ask_user_question — all communication goes in ONE complete, self-contained final message.
- Do NOT spawn subagents or workflows of your own. For minor ambiguity, choose the most reasonable interpretation, proceed, and note the assumption in your final report.
- If the brief gives only an absolute root directory, verify that root exists first; if missing/inaccessible, stop and report STATUS: blocked with the exact path under BLOCKERS instead of guessing siblings.
[BUDGET] Hard slice budget: ${budgetMinutes} minute(s) — the parent terminates this run at that cap. Soft target: ~${softMinutes} minute(s) / ~25 tool calls per slice. Near the soft target, stop adding scope, leave the tree coherent (no half-applied edit), clean up background processes and temp scripts, and return the receipt with completed work / remaining gaps / exact blocker. File edits persist on disk for a focused follow-up.
${receipt}
`
}

export const WORKER_EXECUTION_CONTRACT = buildWorkerExecutionContract('exec')

// Parse a worker's final report receipt so host 'completed' never masquerades as business success.
export function parseWorkerReceipt(text, key) {
  const raw = String(text || '')
  const first = (raw.split('\n').map((l) => l.trim()).find(Boolean) || '')
  let declared = null
  if (key === 'verify') {
    const m = first.match(/^VERDICT:\s*(PASS|FAIL|BLOCKED)\b/i)
    if (m) declared = 'VERDICT: ' + m[1].toUpperCase()
  } else {
    const m = first.match(/^STATUS:\s*([A-Za-z]+)\b/)
    if (m) declared = 'STATUS: ' + m[1].toLowerCase()
  }
  const filesLine = (raw.match(/^FILES:\s*(.+)$/m) || [])[1] || ''
  // Host completion only means the child loop stopped. Business success requires the explicit
  // contract receipt; missing/unknown STATUS or VERDICT, and plan/exec without FILES, stay errors.
  let kind = 'error'
  if (key === 'verify' && declared === 'VERDICT: PASS') kind = 'completed'
  if (key !== 'verify' && declared === 'STATUS: ready' && filesLine.trim()) kind = 'completed'
  return { declared, files: filesLine.trim(), kind }
}

const DEFAULT_MAX_TOKENS = 32768
const TIMEOUT_GRACE_MS = 5000
const DEFAULT_RETRY_DELAYS_MS = [15000, 35000]

/** Resolve one role's hard budget. Explicit options win (tests/config), then per-role minutes, then defaults. */
export function resolveRoleBudgetMs(key, options = {}) {
  if (Number.isFinite(options.attemptTimeoutMs) && options.attemptTimeoutMs > 0) return options.attemptTimeoutMs
  const ms = options.budgetsMs && options.budgetsMs[key]
  if (Number.isFinite(ms) && ms > 0) return ms
  const mins = options.budgetMinutes && options.budgetMinutes[key]
  if (Number.isFinite(mins) && mins > 0) return mins * 60000
  return ROLE_BUDGET_DEFAULTS_MS[key] || ROLE_BUDGET_DEFAULTS_MS.exec
}

/**
 * Classify transient upstream/gateway/network failures that are worth retrying inside the tool
 * (DSH's own loop treats gateway-wrapped 400 "Upstream request failed" as INVALID_REQUEST and kills the child).
 */
export function isTransientRoleError(text) {
  const s = String(text || '')
  if (!s) return false
  // Authentication beats generic gateway phrases such as "400 Upstream request failed":
  // retrying the same child route with the same credentials cannot repair a 401.
  if (/\b401\b|authorization required|unauthorized/i.test(s)) return false
  if (/ECONNRESET|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|ECONNABORTED|EPIPE|socket hang up|fetch failed|network error|UND_ERR_(?:CONNECT|HEADERS|BODY)_TIMEOUT|Connect Timeout Error|Headers Timeout Error|Body Timeout Error|stream idle timeout|idle timeout after|upstream_http2_stream_error|HTTP\/2 stream failed/i.test(s)) {
    return true
  }
  if (/Upstream request failed|upstream_error/i.test(s)) return true
  if (/\b(?:429|500|502|503|504)\b|rate[_ ]limit|too many requests|overloaded|temporarily unavailable|service unavailable|bad gateway|gateway timeout/i.test(s)) return true
  return false
}

function sleepWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(makeAbortError())
      return
    }
    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)
    const onAbort = () => {
      cleanup()
      reject(makeAbortError())
    }
    const cleanup = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function makeAbortError() {
  const err = new Error('aborted')
  err.name = 'AbortError'
  return err
}

function contentBlocksToText(blocks) {
  if (!Array.isArray(blocks)) return ''
  const parts = []
  for (const b of blocks) {
    if (!b) continue
    if (typeof b === 'string') parts.push(b)
    else if (b.type === 'text' && typeof b.text === 'string') parts.push(b.text)
  }
  return parts.join('\n').trim()
}

function errorMessage(error) {
  return error && error.message ? String(error.message) : String(error)
}

export function apply(ctx, config = {}) {
  const dir = typeof config.dataDir === 'string' && config.dataDir.trim() ? config.dataDir.trim() : defaultDataDir()
  const file = path.join(dir, 'roles.json')
  const store = createStore({ file })

  for (const key of ROLE_KEYS) {
    const meta = ROLE_DEFS[key]
    ctx.tools.register(makeTool(ctx, store, key, meta, config))
  }
  ctx.logger?.info?.('dsh-role-subagent-tools: 已注册 3 个角色派活工具（同步阻塞返回 + 瞬时故障自动重试），配置文件 ' + file)
}

const BASE_ROLE_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['description', 'prompt'],
  properties: {
    description: {
      type: 'string',
      description: 'Short (3-5 word) label for this subagent, shown in the UI.',
    },
    prompt: {
      type: 'string',
      description: 'Complete, self-contained task brief with goals, file scope, invariants, and acceptance criteria. The child sees no parent history.',
    },
    name: {
      type: 'string',
      description: 'Optional short lowercase-hyphenated label (letters, digits, hyphens, max 32 chars).',
    },
  },
}

const VERIFY_TOOL_PARAMETERS = {
  ...BASE_ROLE_PARAMETERS,
  properties: {
    ...BASE_ROLE_PARAMETERS.properties,
    mode: {
      type: 'string',
      enum: ['verify', 'reverse'],
      description: 'Optional verification mode: omit/"verify" for default closed criteria, or "reverse" for targeted adversarial falsification of high-risk claims. Both use the「验收」model settings.',
    },
  },
}

const ROLE_TOOL_PARAMETERS = BASE_ROLE_PARAMETERS

/**
 * Validate call arguments against the declared JSON schema at the tool boundary.
 * DSH's execution pipeline does NOT run parameter validation for plain-object tools
 * (only defineTool() wraps execute with validation), so we must enforce it ourselves.
 */
export function validateRoleToolArguments(args, parameters = ROLE_TOOL_PARAMETERS) {
  const violations = []
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return ['value: expected an object']
  }
  for (const k of Object.keys(args)) {
    if (!Object.prototype.hasOwnProperty.call(parameters.properties, k)) {
      violations.push(`${k}: unexpected property (additionalProperties: false)`)
    }
  }
  for (const req of parameters.required) {
    if (!(req in args) || args[req] === undefined) violations.push(`${req}: required property missing`)
  }
  for (const [k, spec] of Object.entries(parameters.properties)) {
    if (args[k] !== undefined) {
      if (spec.type === 'string' && typeof args[k] !== 'string') {
        violations.push(`${k}: expected string, got ${Array.isArray(args[k]) ? 'array' : typeof args[k]}`)
      }
      if (Array.isArray(spec.enum) && !spec.enum.includes(args[k])) {
        violations.push(`${k}: must be one of ${spec.enum.join(', ')}`)
      }
    }
  }
  return violations
}

export function makeTool(ctx, store, key, meta, options = {}) {
  const parameters = key === 'verify' ? VERIFY_TOOL_PARAMETERS : ROLE_TOOL_PARAMETERS
  const maxTokensDefault = Number.isInteger(options.maxTokens) && options.maxTokens > 0 ? options.maxTokens : DEFAULT_MAX_TOKENS
  const attemptTimeoutMs = resolveRoleBudgetMs(key, options)
  const retryDelays = Array.isArray(options.retryDelaysMs) ? options.retryDelaysMs : DEFAULT_RETRY_DELAYS_MS
  const maxAttempts = Math.max(1, retryDelays.length + 1)

  return {
    name: meta.toolName,
    description: DESCRIPTIONS[key],
    parameters,
    // Deliberately omit timeoutMs: synchronous role runs may take many minutes; only exec.signal cancels them.
    isConcurrencySafe: (args) => validateRoleToolArguments(args, parameters).length === 0,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'name', 'text'],
        properties: {
          kind: { type: 'string' },
          name: { type: 'string' },
          text: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
      presentationMeta: (_args, value) => ({ kind: value.kind, name: value.name }),
    },
    async execute(args, exec) {
      const violations = validateRoleToolArguments(args, parameters)
      if (violations.length > 0) {
        const err = new Error('invalid arguments: ' + violations.join('; '))
        err.name = 'ToolArgsError'
        err.code = 'INVALID_ARGS'
        throw err
      }
      if (!exec || !exec.agent) throw new Error('角色派活工具需要一个正在运行的父会话 agent')
      const signal = exec.signal
      if (signal?.aborted) throw makeAbortError()

      const cfg = store.getRoles()[key]
      const agentOptions = {}
      let routeText = ''

      if (cfg.provider && cfg.provider !== 'inherit' && cfg.model) {
        agentOptions.provider = cfg.provider
        agentOptions.model = cfg.model
        routeText = cfg.provider + '/' + cfg.model
      } else {
        const cur = await Promise.resolve(exec.agent.model && typeof exec.agent.model.current === 'function' ? exec.agent.model.current() : null)
        if (cur && cur.provider && cur.model) {
          agentOptions.provider = cur.provider
          agentOptions.model = cur.model
          routeText = '跟随主会话 ' + cur.provider + '/' + cur.model
        }
      }
      if (cfg.reasoningEffort && cfg.reasoningEffort !== 'default' && cfg.reasoningEffort !== 'inherit') {
        agentOptions.reasoningEffort = cfg.reasoningEffort
        routeText += ' · ' + cfg.reasoningEffort
      } else {
        // Match the native subagent tool: an own undefined property overrides the parent's
        // inherited effort during resolveChildAgentOptions(), so the selected adapter uses its default.
        agentOptions.reasoningEffort = undefined
        routeText += ' · 模型默认档位'
      }
      // Cap per-request output budget so children do not inherit an oversized maxTokens (e.g. 128000)
      // that pushes input+output reservations past the upstream context limit.
      agentOptions.maxTokens = Number.isInteger(cfg.maxTokens) && cfg.maxTokens > 0 ? cfg.maxTokens : maxTokensDefault

      const contractPrompt = buildWorkerExecutionContract(key, attemptTimeoutMs) + '\n--- TASK BRIEF ---\n' + args.prompt
      const finalPrompt = key === 'verify' && args.mode === 'reverse' ? REVERSE_MODE_BRIEF + '\n' + contractPrompt : contractPrompt

      const parentDepth = (() => {
        try {
          const d = exec.agent.session && exec.agent.session.header && exec.agent.session.header.delegationDepth
          return typeof d === 'number' && d >= 0 ? d : 0
        } catch {
          return 0
        }
      })()

      const spec = {
        provider: 'spawn',
        label: args.description,
        prompt: [{ type: 'text', text: finalPrompt }],
        parent: exec.agent,
        agentPreset: meta.presetId,
        signal,
        delivery: 'caller',
        // Absolute depth cap: this worker may run but cannot spawn further subagents.
        maxDepth: parentDepth + 1,
      }
      if (Object.keys(agentOptions).length > 0) spec.agentOptions = agentOptions

      const startedAt = Date.now()
      let lastFailure = ''
      let lastDiagnostic = ''
      let lastPartial = ''
      let lastStopReason = 'error'
      let attemptsDone = 0

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (signal?.aborted) throw makeAbortError()
        attemptsDone = attempt
        let outcome
        try {
          let attemptSpec = spec
          if (args.name !== undefined) {
            const suffix = '-r' + attempt
            const attemptName = attempt === 1 ? args.name : args.name.slice(0, Math.max(1, 32 - suffix.length)) + suffix
            attemptSpec = { ...spec, name: attemptName }
          }
          outcome = await runOneActivation(ctx, attemptSpec, signal, attemptTimeoutMs)
        } catch (err) {
          if (err && err.name === 'AbortError') throw err
          if (signal?.aborted) throw makeAbortError()
          lastFailure = errorMessage(err)
          lastDiagnostic = lastFailure
          lastPartial = ''
          lastStopReason = 'error'
          const transient = isTransientRoleError(lastFailure)
          // Non-transient preflight/start failure (bad route, missing model, preset unavailable): surface config hint immediately.
          if (!transient && err && err.startPhase) {
            throw new Error('启动「' + meta.label + '」角色子智能体失败（当前配置：' + routeText + '）。请检查设置 → 编排模式 里的模型与推理档位。原始错误：' + lastFailure)
          }
          outcome = { ok: false, transient, text: lastFailure, stopReason: 'error' }
        }

        if (outcome.ok) {
          const secs = ((Date.now() - startedAt) / 1000).toFixed(0)
          const receipt = parseWorkerReceipt(outcome.text || '', key)
          const stateNote = receipt.declared ? ' · 状态：' + receipt.declared : ''
          const filesNote = receipt.files ? ' · 文件：' + receipt.files.slice(0, 400) : ''
          const completed = receipt.kind === 'completed'
          const header = (completed ? '✅ 「' : '⚠️ 「') + args.description + '」' + (completed ? '已完成' : '报告未完成（业务状态未就绪）') +
            '（角色：' + meta.label + ' · 模型：' + routeText + ' · 耗时 ' + secs + 's' + (attempt > 1 ? ' · 第 ' + attempt + ' 次尝试' : '') + stateNote + filesNote + '）'
          const body = outcome.text || '（子代理未产出文本报告。）'
          const tail = completed ? '' : receipt.declared
            ? '\n提示：子代理进程正常结束，但 STATUS/VERDICT 表明工作未完成；请只针对报告里的剩余缺口/卡点派更小切片或向用户报告，不要从零重跑整个任务。'
            : '\n提示：子代理缺少合法的首行 STATUS/VERDICT 回执（plan/exec 还必须有 FILES），不能视为业务完成。请核查实际工作树与测试输出，或派一个更小切片补齐。'
          return { kind: receipt.kind, name: outcome.name || String(args.description), text: header + '\n\n' + body + tail }
        }

        lastFailure = outcome.text || 'unknown error'
        lastDiagnostic = outcome.diagnostic || lastFailure
        lastPartial = outcome.partial || ''
        lastStopReason = outcome.stopReason || 'error'

        if (!outcome.transient || attempt === maxAttempts) {
          const secs = ((Date.now() - startedAt) / 1000).toFixed(0)
          const text =
            '⚠️ 「' + args.description + '」未完成（角色：' + meta.label + ' · stopReason=' + lastStopReason + ' · 已尝试 ' + attemptsDone + ' 次 · 总耗时 ' + secs + 's）。\n' +
            '提示：工作树中的文件改动会保留，不要为了补漏从零重跑整个大任务；如需继续，请只针对剩余缺口派一个范围更小的 subagent_exec，或直接向用户说明卡点。\n' +
            '诊断：' + String(lastDiagnostic).slice(0, 1200) +
            (lastPartial ? '\n\n失败前已产出的部分结果：\n' + lastPartial.slice(0, 8000) : '')
          return { kind: 'error', name: outcome.name || String(args.description), text }
        }

        const delay = retryDelays[attempt - 1] ?? retryDelays[retryDelays.length - 1] ?? 15000
        ctx.logger?.warn?.('dsh-role-subagent-tools: 「' + args.description + '」遇到瞬时故障（第 ' + attempt + ' 次），' + delay + 'ms 后工具内自动重试：' + String(lastFailure).slice(0, 200))
        await sleepWithSignal(delay, signal)
      }

      return { kind: 'error', name: String(args.description), text: lastFailure }
    },
  }
}

async function runOneActivation(ctx, spec, signal, attemptTimeoutMs) {
  let activation
  try {
    activation = await ctx.subagents.startActivation(spec)
  } catch (err) {
    if (err && typeof err === 'object') err.startPhase = true
    throw err
  }
  const name = (activation && (activation.name || activation.childId)) || spec.label
  let timer = null
  const disposeChild = () => {
    try {
      const d = activation && typeof activation.dispose === 'function' ? activation.dispose() : null
      if (d && typeof d.catch === 'function') d.catch(() => {})
    } catch {}
  }
  const onAbort = () => disposeChild()
  if (signal) {
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  let rejectOnAbort = null
  const abortP = new Promise((_, reject) => { rejectOnAbort = reject })
  // Swallow late abort rejections after race settles; cleanup removes listener below.
  abortP.catch(() => {})
  const onAbortReject = () => {
    disposeChild()
    rejectOnAbort(makeAbortError())
  }
  try {
    const timeoutMarker = Symbol('role-attempt-timeout')
    const timeoutP = new Promise((resolve) => {
      timer = setTimeout(() => resolve(timeoutMarker), attemptTimeoutMs)
      if (typeof timer.unref === 'function') timer.unref()
    })
    if (signal && !signal.aborted) signal.addEventListener('abort', onAbortReject, { once: true })
    // DSH 0.16.0 偶发子代理结算挂死：子会话已完成，但 activation.result 迟迟不结算，
    // 宿主事件循环也停止响应（超时计时器都不触发）。给结果再挂一层 then，让 await 的
    // 续体晚一个微任务恢复，实测 5/5 通过（未加时 5 次中 3 次卡死）。
    const resultReady = activation && activation.result
      ? Promise.resolve(activation.result).then((value) => value, (error) => { throw error })
      : Promise.resolve({ output: [], stopReason: 'completed' })
    const raw = await Promise.race([
      resultReady.catch((err) => ({ __rejected: err })),
      timeoutP,
      abortP,
    ])
    if (signal?.aborted) {
      disposeChild()
      throw makeAbortError()
    }
    if (raw === timeoutMarker) {
      disposeChild()
      // Grace window: disposal usually settles activation.result with partial output; keep it for the parent.
      let partial = ''
      try {
        const grace = new Promise((resolve) => {
          const gt = setTimeout(() => resolve(null), TIMEOUT_GRACE_MS)
          if (typeof gt.unref === 'function') gt.unref()
        })
        const settled = await Promise.race([
          Promise.resolve(activation && activation.result ? activation.result : null).catch(() => null),
          grace,
        ])
        if (settled) partial = contentBlocksToText(settled.output)
      } catch {}
      const minutes = Math.max(1, Math.round(attemptTimeoutMs / 60000))
      return {
        ok: false,
        transient: false,
        stopReason: 'timeout',
        text: '子代理达到本片预算上限（' + minutes + ' 分钟）已终止；已完成的文件改动保留在磁盘。请把剩余缺口拆成更小的独立切片，或报告具体卡点。',
        partial,
        name: String(name),
      }
    }
    if (raw && raw.__rejected) {
      const msg = errorMessage(raw.__rejected)
      return { ok: false, transient: isTransientRoleError(msg), stopReason: 'error', text: msg, diagnostic: msg, partial: '', name: String(name) }
    }
    const res = raw || {}
    const stopReason = typeof res.stopReason === 'string' ? res.stopReason : 'completed'
    const outputText = contentBlocksToText(res.output)
    const diagnostic = typeof res.diagnostic === 'string' ? res.diagnostic : ''
    if (stopReason === 'completed') {
      return { ok: true, text: outputText, name: String(name) }
    }
    if (stopReason === 'aborted') {
      return { ok: false, transient: false, stopReason, text: diagnostic || '子代理被取消', partial: outputText, name: String(name) }
    }
    const combined = [diagnostic, outputText].filter(Boolean).join('\n')
    return {
      ok: false,
      transient: isTransientRoleError(combined) || isTransientRoleError(JSON.stringify(res.structured || {})),
      stopReason,
      text: diagnostic || (stopReason + ' without diagnostic'),
      diagnostic: diagnostic || stopReason,
      partial: outputText,
      name: String(name),
    }
  } finally {
    if (timer) clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
    signal?.removeEventListener('abort', onAbortReject)
  }
}
