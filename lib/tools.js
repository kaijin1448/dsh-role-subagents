import path from 'node:path'
import { createStore, defaultDataDir, ROLE_KEYS, ROLE_DEFS } from './store.js'
import { REVERSE_MODE_BRIEF } from './method-prompts.js'

export const name = 'dsh-role-subagent-tools'
export const inject = ['tools', 'subagents']

const DESCRIPTIONS = {
  plan:
    'Delegate a PLAN subtask to a fresh plan-role subagent. Use it for medium/large, cross-module, or ambiguous tasks to verify current state, ' +
    'run one bounded analysis pass to pin invariants, and split work into the smallest independently verifiable slices with file lists, ' +
    'non-conflicting batch/dependency order, and concrete acceptance checks. Skip for small single-file tasks (size the process to the task). ' +
    'Model and reasoning effort for this role are chosen on the settings page (编排模式). ' +
    'Starts an independently managed subagent and immediately returns its name. Its final plan is delivered automatically on completion.',
  exec:
    'Delegate an EXECUTION subtask to a fresh execution-role subagent. Keep one dispatch to one independently verifiable slice and pass complete ' +
    'scope, target files, invariants, and acceptance criteria in prompt (the child has zero parent history). It works in small edit-then-verify ' +
    'steps and self-verifies. Model and reasoning effort for this role are chosen on the settings page (编排模式). ' +
    'Starts an independently managed subagent and immediately returns its name. Its final report is delivered automatically on completion. ' +
    'Use send_message to steer it, or send verification failure evidence back for the smallest in-place fix rather than replanning everything.',
  verify:
    'Delegate an INDEPENDENT VERIFICATION subtask to a fresh verification-role subagent that has not participated in planning or implementation. ' +
    'Optional parameter `mode`: omit or "verify" for default closed acceptance criteria (judges strictly against the brief, out-of-brief concerns go in RISKS not FAIL); ' +
    '"reverse" for adversarial falsification / 反向验收 (tries to falsify claims via real call paths, positive controls and side-effect checks — use for parameter/contract boundaries, ' +
    'security/permissions, shared-state merges, or repeated fix failures; reports CONFIRMED_ISSUE with minimal repro vs HELD). Both modes read model and reasoning effort ' +
    'from the single「验收」card on the settings page (编排模式) and return a strict first-line VERDICT: PASS / FAIL / BLOCKED. ' +
    'Starts an independently managed subagent and immediately returns its name. Its verdict is delivered automatically on completion.',
}

export function apply(ctx, config = {}) {
  const dir = typeof config.dataDir === 'string' && config.dataDir.trim() ? config.dataDir.trim() : defaultDataDir()
  const file = path.join(dir, 'roles.json')
  const store = createStore({ file })

  for (const key of ROLE_KEYS) {
    const meta = ROLE_DEFS[key]
    ctx.tools.register(makeTool(ctx, store, key, meta))
  }
  ctx.logger?.info?.('dsh-role-subagent-tools: 已注册 3 个角色派活工具，配置文件 ' + file)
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
      description: 'Optional short lowercase-hyphenated child name (letters, digits, hyphens, max 32 chars).',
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
      description: 'Optional verification mode: "verify" (default closed criteria, no extra tests) or "reverse" (adversarial falsification). Both use the「验收」model settings.',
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

export function makeTool(ctx, store, key, meta) {
  const parameters = key === 'verify' ? VERIFY_TOOL_PARAMETERS : ROLE_TOOL_PARAMETERS
  return {
    name: meta.toolName,
    description: DESCRIPTIONS[key],
    parameters,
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
    isConcurrencySafe: (args) => validateRoleToolArguments(args, parameters).length === 0,
    async execute(args, exec) {
      const violations = validateRoleToolArguments(args, parameters)
      if (violations.length > 0) {
        const err = new Error('invalid arguments: ' + violations.join('; '))
        err.name = 'ToolArgsError'
        err.code = 'INVALID_ARGS'
        throw err
      }
      if (!exec || !exec.agent) throw new Error('角色派活工具需要一个正在运行的父会话 agent')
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
        routeText += ' · 模型默认档位'
      }

      let run
      try {
        const finalPrompt = key === 'verify' && args.mode === 'reverse' ? REVERSE_MODE_BRIEF + '\n' + args.prompt : args.prompt
        const spec = {
          provider: 'spawn',
          label: args.description,
          prompt: [{ type: 'text', text: finalPrompt }],
          parent: exec.agent,
          agentPreset: meta.presetId,
          signal: exec.signal,
          delivery: 'parent',
        }
        if (typeof args.name === 'string' && args.name.trim()) spec.name = args.name.trim()
        if (Object.keys(agentOptions).length > 0) spec.agentOptions = agentOptions
        run = await ctx.subagents.startActivation(spec)
      } catch (error) {
        throw new Error('启动「' + meta.label + '」角色子智能体失败（当前配置：' + routeText + '）。请检查设置 → 编排模式 里的模型与推理档位。原始错误：' + (error && error.message ? error.message : String(error)))
      }

      return {
        kind: 'activation',
        name: run.name,
        text: 'started subagent ' + run.name + '（角色：' + meta.label + ' · 模型：' + routeText + '）',
      }
    },
  }
}
