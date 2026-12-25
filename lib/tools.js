import path from 'node:path'
import { createStore, defaultDataDir, ROLE_KEYS, ROLE_DEFS } from './store.js'

export const name = 'dsh-role-subagent-tools'
export const inject = ['tools', 'subagents']

const DESCRIPTIONS = {
  plan:
    'Delegate a PLAN subtask to a fresh plan-role subagent. Use it for medium/large, cross-module, or ambiguous tasks to verify current state, ' +
    'pin invariants, split work into non-conflicting slices with file lists, batch/dependency order, and concrete acceptance checks. ' +
    'Skip for small single-file tasks (size the process to the task). Model and reasoning effort for this role are chosen on the settings page (角色子智能体). ' +
    'Starts an independently managed subagent and immediately returns its name. Its final plan is delivered automatically on completion.',
  exec:
    'Delegate an EXECUTION subtask to a fresh execution-role subagent. Pass complete scope, target files, invariants, and acceptance criteria in prompt ' +
    '(the child has zero parent history). It implements the change and self-verifies. Model and reasoning effort for this role are chosen on the settings page (角色子智能体). ' +
    'Starts an independently managed subagent and immediately returns its name. Its final report is delivered automatically on completion. ' +
    'Use send_message to steer it while it runs or continue it after it finishes.',
  verify:
    'Delegate an INDEPENDENT VERIFICATION subtask to a fresh verification-role subagent that has not participated in planning or implementation. ' +
    'Use it for cross-module, security/permission, or multi-worker merges, when the executor left claims unverified, and for the mandatory post-merge build/test check. ' +
    'It runs build/tests itself and reports pass/fail with evidence. Model and reasoning effort for this role are chosen on the settings page (角色子智能体). ' +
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

export function makeTool(ctx, store, key, meta) {
  return {
    name: meta.toolName,
    description: DESCRIPTIONS[key],
    parameters: {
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
    },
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
    isConcurrencySafe: () => true,
    async execute(args, exec) {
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
        const spec = {
          provider: 'spawn',
          label: args.description,
          prompt: [{ type: 'text', text: args.prompt }],
          parent: exec.agent,
          agentPreset: meta.presetId,
          signal: exec.signal,
          delivery: 'parent',
        }
        if (typeof args.name === 'string' && args.name.trim()) spec.name = args.name.trim()
        if (Object.keys(agentOptions).length > 0) spec.agentOptions = agentOptions
        run = await ctx.subagents.startActivation(spec)
      } catch (error) {
        throw new Error('启动「' + meta.label + '」角色子智能体失败（当前配置：' + routeText + '）。请检查设置 → 角色子智能体 里的模型与推理档位。原始错误：' + (error && error.message ? error.message : String(error)))
      }

      return {
        kind: 'activation',
        name: run.name,
        text: 'started subagent ' + run.name + '（角色：' + meta.label + ' · 模型：' + routeText + '）',
      }
    },
  }
}
