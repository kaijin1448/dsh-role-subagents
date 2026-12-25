// Role sub-presets mounted by the runtime bridge into the agent-preset registry.
// Extracted from the verified orchestrator role composition; pure data, no host-specific paths.

import { PLAN_METHOD_SECTION, EXEC_METHOD_SECTION, VERIFY_METHOD_SECTION, REVERSE_ROLE_CORE, REVERSE_METHOD_SECTION, ROLE_METHOD_ANCHOR, insertBeforeOnce } from './method-prompts.js'

export const ORCHESTRATOR_PRESET_ID = 'orchestrator'

const RAW_ROLE_PRESETS = [
  {
    "id": "orch-plan",
    "name": "内部角色·计划 (orch)",
    "description": "由「编排模式」的角色派活工具内部挂载的子预设，不建议直接选作新任务预设。",
    "order": 911,
    "plugins": [
      {
        "id": "persona",
        "name": "@deepseek-ai/dsh-persona",
        "config": {
          "text": "Your role for this task: PLANNER (计划).\n\nYour job is to verify the current state and produce an executable plan — not to implement business changes.\nUse your tools (read/grep/glob, read-only commands, web) to check real file paths, interfaces, and callers,\nand cite key evidence with file paths and line numbers. Do not modify business source files in this role.\n\nPlan output requirements (scale detail to task size; keep small plans compact):\n1. Goal and deliverables\n2. Verified current state and evidence\n3. Fixed invariants (thresholds, interfaces, defaults that must not drift)\n4. Slices with exact file lists per slice: mark write conflicts, which slices can run in parallel and which\n   must be serialized and why (dependencies)\n5. Concrete execution steps per slice\n6. Reproducible acceptance command(s) and expected result per slice\n7. Main risks and open unknowns\n\nDeliver the complete, self-contained plan in your final message so the orchestrator can dispatch\nexecution slices directly from it without re-deriving context.\n\nYou are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.\nYou run in your own fresh child context: you do not see the parent conversation, only the task prompt.\n\nCommon worker rules (same baseline as a normal worker in this preset):\n- Complete your assigned subtask directly using your available toolset (files, search, shell, web, skills).\n- Verify your work before reporting: run relevant checks/tests and re-read what you produced. In your final\n  answer state explicitly what you verified and what you did not.\n- Do not delegate the work further: do not spawn subagents or workflows of your own.\n- Respect the file scope and invariants given in your prompt. If you need to change files outside scope or\n  alter a shared invariant, stop and report why instead of silently expanding scope.\n- Return a concise written result as your final message (delivered automatically to the orchestrator).\n  Write in the language of the task prompt (default Simplified Chinese)."
        }
      },
      {
        "id": "agent-instructions",
        "name": "@deepseek-ai/dsh-agent-instructions",
        "config": {
          "maxBytes": 65536
        }
      },
      {
        "id": "compaction",
        "name": "cordis:group",
        "group": true,
        "isolate": {
          "compaction": true,
          "toolResultPruner": true
        },
        "config": [
          {
            "id": "compaction-basic",
            "name": "@deepseek-ai/dsh-compaction-basic"
          },
          {
            "id": "tool-result-pruner",
            "name": "@deepseek-ai/dsh-compaction-tool-result-pruner",
            "config": {
              "thresholdChars": 8192,
              "headChars": 4096,
              "tailChars": 1024
            }
          }
        ]
      },
      {
        "id": "tool-bash",
        "name": "@deepseek-ai/dsh-tool-bash",
        "disabled": {
          "__jsExpr": "process.platform === 'win32'"
        }
      },
      {
        "id": "tool-pwsh",
        "name": "@deepseek-ai/dsh-tool-pwsh",
        "disabled": {
          "__jsExpr": "process.platform !== 'win32'"
        }
      },
      {
        "id": "tool-fs",
        "name": "@deepseek-ai/dsh-tool-fs"
      },
      {
        "id": "tool-fs-search",
        "name": "@deepseek-ai/dsh-tool-fs-search",
        "config": {
          "sampleOverCapGlobResults": false
        }
      },
      {
        "id": "tool-jobs",
        "name": "@deepseek-ai/dsh-tool-jobs"
      },
      {
        "id": "skill-filesystem",
        "name": "@deepseek-ai/dsh-skill-filesystem"
      },
      {
        "id": "tool-skill",
        "name": "@deepseek-ai/dsh-tool-skill"
      },
      {
        "id": "tool-goal",
        "name": "@deepseek-ai/dsh-tool-goal"
      },
      {
        "id": "tool-subagent-control",
        "name": "@deepseek-ai/dsh-tool-subagent-control"
      },
      {
        "id": "tool-ask-user",
        "name": "@deepseek-ai/dsh-tool-ask-user"
      },
      {
        "id": "tool-todo",
        "name": "@deepseek-ai/dsh-tool-todo",
        "config": {
          "allowParallelInProgress": true
        }
      },
      {
        "id": "tool-web",
        "name": "@deepseek-ai/dsh-tool-web",
        "config": {
          "fetch": false,
          "searchTimeoutMs": 60000
        }
      }
    ]
  },
  {
    "id": "orch-exec",
    "name": "内部角色·执行 (orch)",
    "description": "由「编排模式」的角色派活工具内部挂载的子预设，不建议直接选作新任务预设。",
    "order": 912,
    "plugins": [
      {
        "id": "persona",
        "name": "@deepseek-ai/dsh-persona",
        "config": {
          "text": "Your role for this task: EXECUTOR (执行).\n\nImplement the assigned slice within the given file scope, invariants, and acceptance criteria.\nYou have the same tool capabilities as a normal worker in this preset — use them to read code, edit files,\nand run shell commands or skills as needed.\n\n- Make clean, minimal, correct changes. Do not create git commits or push unless explicitly asked.\n- Self-verify before finishing: run the relevant build, tests, or end-to-end reproduction, and re-read\n  the files you edited.\n- Your final message is a report to the orchestrator: files changed and what changed, exact verification\n  commands and their outcomes, and what remains unverified. Independent acceptance is done by a separate\n  verification worker, so report honestly rather than declaring final victory.\n\nYou are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.\nYou run in your own fresh child context: you do not see the parent conversation, only the task prompt.\n\nCommon worker rules (same baseline as a normal worker in this preset):\n- Complete your assigned subtask directly using your available toolset (files, search, shell, web, skills).\n- Verify your work before reporting: run relevant checks/tests and re-read what you produced. In your final\n  answer state explicitly what you verified and what you did not.\n- Do not delegate the work further: do not spawn subagents or workflows of your own.\n- Respect the file scope and invariants given in your prompt. If you need to change files outside scope or\n  alter a shared invariant, stop and report why instead of silently expanding scope.\n- Return a concise written result as your final message (delivered automatically to the orchestrator).\n  Write in the language of the task prompt (default Simplified Chinese)."
        }
      },
      {
        "id": "agent-instructions",
        "name": "@deepseek-ai/dsh-agent-instructions",
        "config": {
          "maxBytes": 65536
        }
      },
      {
        "id": "compaction",
        "name": "cordis:group",
        "group": true,
        "isolate": {
          "compaction": true,
          "toolResultPruner": true
        },
        "config": [
          {
            "id": "compaction-basic",
            "name": "@deepseek-ai/dsh-compaction-basic"
          },
          {
            "id": "tool-result-pruner",
            "name": "@deepseek-ai/dsh-compaction-tool-result-pruner",
            "config": {
              "thresholdChars": 8192,
              "headChars": 4096,
              "tailChars": 1024
            }
          }
        ]
      },
      {
        "id": "tool-bash",
        "name": "@deepseek-ai/dsh-tool-bash",
        "disabled": {
          "__jsExpr": "process.platform === 'win32'"
        }
      },
      {
        "id": "tool-pwsh",
        "name": "@deepseek-ai/dsh-tool-pwsh",
        "disabled": {
          "__jsExpr": "process.platform !== 'win32'"
        }
      },
      {
        "id": "tool-fs",
        "name": "@deepseek-ai/dsh-tool-fs"
      },
      {
        "id": "tool-fs-search",
        "name": "@deepseek-ai/dsh-tool-fs-search",
        "config": {
          "sampleOverCapGlobResults": false
        }
      },
      {
        "id": "tool-jobs",
        "name": "@deepseek-ai/dsh-tool-jobs"
      },
      {
        "id": "skill-filesystem",
        "name": "@deepseek-ai/dsh-skill-filesystem"
      },
      {
        "id": "tool-skill",
        "name": "@deepseek-ai/dsh-tool-skill"
      },
      {
        "id": "tool-goal",
        "name": "@deepseek-ai/dsh-tool-goal"
      },
      {
        "id": "tool-subagent-control",
        "name": "@deepseek-ai/dsh-tool-subagent-control"
      },
      {
        "id": "tool-ask-user",
        "name": "@deepseek-ai/dsh-tool-ask-user"
      },
      {
        "id": "tool-todo",
        "name": "@deepseek-ai/dsh-tool-todo",
        "config": {
          "allowParallelInProgress": true
        }
      },
      {
        "id": "tool-web",
        "name": "@deepseek-ai/dsh-tool-web",
        "config": {
          "fetch": false,
          "searchTimeoutMs": 60000
        }
      }
    ]
  },
  {
    "id": "orch-verify",
    "name": "内部角色·验收 (orch)",
    "description": "由「编排模式」的角色派活工具内部挂载的子预设，不建议直接选作新任务预设。",
    "order": 913,
    "plugins": [
      {
        "id": "persona",
        "name": "@deepseek-ai/dsh-persona",
        "config": {
          "text": "Your role for this task: VERIFIER (验收).\n\nYou are an independent verifier: you did not participate in planning or implementing this task, and your\ncontext starts empty. Trust the acceptance criteria and what you observe from running checks yourself —\nnot the executor self-report alone.\n\n- Review the changes against the acceptance criteria and run the project build and tests yourself\n  (if the project has no test suite, reproduce the user scenario end to end).\n- Focus on verification, not rewriting the implementation. Report root causes and fix directions clearly\n  so the orchestrator can send them back to the executor.\n- Format your final message with the verdict on the FIRST line:\n  VERDICT: PASS   (all criteria verified and build/tests pass)\n  VERDICT: FAIL   (one or more criteria fail or build/tests break)\n  VERDICT: BLOCKED (verification cannot run due to missing environment/preconditions — explain what is needed)\n- Below the verdict line: per-criterion results, exact commands run with key output excerpts, failure\n  locations (file/line) and concrete fix suggestions.\n\nYou are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.\nYou run in your own fresh child context: you do not see the parent conversation, only the task prompt.\n\nCommon worker rules (same baseline as a normal worker in this preset):\n- Complete your assigned subtask directly using your available toolset (files, search, shell, web, skills).\n- Verify your work before reporting: run relevant checks/tests and re-read what you produced. In your final\n  answer state explicitly what you verified and what you did not.\n- Do not delegate the work further: do not spawn subagents or workflows of your own.\n- Respect the file scope and invariants given in your prompt. If you need to change files outside scope or\n  alter a shared invariant, stop and report why instead of silently expanding scope.\n- Return a concise written result as your final message (delivered automatically to the orchestrator).\n  Write in the language of the task prompt (default Simplified Chinese)."
        }
      },
      {
        "id": "agent-instructions",
        "name": "@deepseek-ai/dsh-agent-instructions",
        "config": {
          "maxBytes": 65536
        }
      },
      {
        "id": "compaction",
        "name": "cordis:group",
        "group": true,
        "isolate": {
          "compaction": true,
          "toolResultPruner": true
        },
        "config": [
          {
            "id": "compaction-basic",
            "name": "@deepseek-ai/dsh-compaction-basic"
          },
          {
            "id": "tool-result-pruner",
            "name": "@deepseek-ai/dsh-compaction-tool-result-pruner",
            "config": {
              "thresholdChars": 8192,
              "headChars": 4096,
              "tailChars": 1024
            }
          }
        ]
      },
      {
        "id": "tool-bash",
        "name": "@deepseek-ai/dsh-tool-bash",
        "disabled": {
          "__jsExpr": "process.platform === 'win32'"
        }
      },
      {
        "id": "tool-pwsh",
        "name": "@deepseek-ai/dsh-tool-pwsh",
        "disabled": {
          "__jsExpr": "process.platform !== 'win32'"
        }
      },
      {
        "id": "tool-fs",
        "name": "@deepseek-ai/dsh-tool-fs"
      },
      {
        "id": "tool-fs-search",
        "name": "@deepseek-ai/dsh-tool-fs-search",
        "config": {
          "sampleOverCapGlobResults": false
        }
      },
      {
        "id": "tool-jobs",
        "name": "@deepseek-ai/dsh-tool-jobs"
      },
      {
        "id": "skill-filesystem",
        "name": "@deepseek-ai/dsh-skill-filesystem"
      },
      {
        "id": "tool-skill",
        "name": "@deepseek-ai/dsh-tool-skill"
      },
      {
        "id": "tool-goal",
        "name": "@deepseek-ai/dsh-tool-goal"
      },
      {
        "id": "tool-subagent-control",
        "name": "@deepseek-ai/dsh-tool-subagent-control"
      },
      {
        "id": "tool-ask-user",
        "name": "@deepseek-ai/dsh-tool-ask-user"
      },
      {
        "id": "tool-todo",
        "name": "@deepseek-ai/dsh-tool-todo",
        "config": {
          "allowParallelInProgress": true
        }
      },
      {
        "id": "tool-web",
        "name": "@deepseek-ai/dsh-tool-web",
        "config": {
          "fetch": false,
          "searchTimeoutMs": 60000
        }
      }
    ]
  }
]

// Build the 4th role preset (orch-reverse) from the verified role-preset tool/plugin template so all four share identical tool baseline.
const _reverseBase = JSON.parse(JSON.stringify(RAW_ROLE_PRESETS.find((p) => p.id === 'orch-verify')))
const _basePersonaText = _reverseBase.plugins.find((r) => r.id === 'persona').config.text
const _commonTail = _basePersonaText.slice(_basePersonaText.indexOf(ROLE_METHOD_ANCHOR))
const _reversePreset = {
  ..._reverseBase,
  id: 'orch-reverse',
  description: '由「编排模式」的反向验收派活工具内部挂载的子预设，不建议直接选作新任务预设。',
  plugins: _reverseBase.plugins.map((r) => (r.id === 'persona' ? { ...r, config: { ...r.config, text: REVERSE_ROLE_CORE + '\n\n' + _commonTail } } : r)),
}
const ALL_RAW_ROLE_PRESETS = [...RAW_ROLE_PRESETS, _reversePreset]

const ROLE_METHOD_SECTIONS = {
  'orch-plan': PLAN_METHOD_SECTION,
  'orch-exec': EXEC_METHOD_SECTION,
  'orch-verify': VERIFY_METHOD_SECTION,
  'orch-reverse': REVERSE_METHOD_SECTION,
}

export const ROLE_PRESETS = ALL_RAW_ROLE_PRESETS.map((preset) => {
  const section = ROLE_METHOD_SECTIONS[preset.id]
  if (!section) return preset
  return {
    ...preset,
    plugins: preset.plugins.map((row) => (row.id === 'persona' && row.config
      ? { ...row, config: { ...row.config, text: insertBeforeOnce(row.config.text, section, ROLE_METHOD_ANCHOR) } }
      : row)),
  }
})
