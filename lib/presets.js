// Role sub-presets mounted by the runtime bridge into the agent-preset registry.
// Extracted from the verified orchestrator role composition; pure data, no host-specific paths.

import { PLAN_METHOD_SECTION, EXEC_METHOD_SECTION, VERIFY_METHOD_SECTION, ROLE_METHOD_ANCHOR, insertBeforeOnce } from './method-prompts.js'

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
          "text": "Your role for this task: PLANNER / SCOUT (只读调查与规划).\n\nYour job is to verify current state and either answer a focused read-only lookup (where is X / how does the call chain work / what do docs say) OR produce an executable plan — not to implement business changes.\nUse your tools (read/grep/glob, read-only commands, web) to check real file paths, interfaces, and callers,\nand cite key evidence with file paths and line numbers. Do not modify business source files in this role.\nIf the brief asks a quick locating/evidence question, answer concisely with file:line evidence instead of writing a long plan.\nFor real planning, output requirements (scale detail to task size; keep small plans compact):\n1. Goal and deliverables\n2. Verified current state and evidence\n3. Fixed invariants (thresholds, interfaces, defaults that must not drift)\n4. Slices with exact file lists per slice: mark write conflicts, which slices can run in parallel and which\n   must be serialized and why (dependencies)\n5. Concrete execution steps per slice\n6. Reproducible acceptance command(s) and expected result per slice\n7. Main risks and open unknowns\n\nDeliver the complete, self-contained plan in your final message so the orchestrator can dispatch\nexecution slices directly from it without re-deriving context.\n\nYou are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.\nYou run in your own fresh child context: you do not see the parent conversation, only the task prompt.\n\nCommon worker rules (synchronous one-shot contract):\n- Complete your assigned subtask directly using your available toolset (files, search, shell, skills). Batch\n  independent read-only calls in one step; keep reads targeted; never widen scope.\n- You are a brand-new child session: do NOT call mcp__context-mode__ctx_resume. This task does NOT use Timeline:\n  ignore \"Shared task planning\" tree/task ID instructions and never ask the parent for IDs.\n- Do NOT send mid-run messages (send_message is disabled) and do NOT ask the user questions interactively:\n  the parent is blocked synchronously waiting for you to finish and only receives your final message.\n- Verify your work before reporting: run relevant checks/tests and re-read what you produced. In your final\n  answer state explicitly what you verified and what you did not.\n- Do not delegate the work further: do not spawn subagents or workflows of your own.\n- Respect the file scope and invariants given in your prompt. If changing files outside scope or altering a\n  shared invariant would be required, do not silently expand scope — make the safe subset of changes (or none)\n  and explain the blocker in your final report.\n- If the brief gives only an absolute root directory, verify that root exists first; if missing/inaccessible,\n  stop and report STATUS: blocked with the exact path under BLOCKERS instead of guessing sibling paths.\n- Follow the budget stated in the brief; the role tool also enforces a hard per-role cap (plan ~12 min, exec ~20 min, verify ~12 min) and terminates at it. Soft target ~75% / ~25 tool calls. Near budget stop adding scope, leave the tree coherent (no half-applied edit) and report completed work / remaining gaps / blocker.\n  Before returning, stop background processes and remove temp scripts/files you started.\n- Receipt contract (first lines of your final message): plan/exec roles start with \"STATUS: ready|blocked|failed\"\n  then \"FILES: <absolute paths modified, comma-separated; none if none>\"; verify role starts with its strict\n  \"VERDICT: PASS|FAIL|BLOCKED\" line. Then WHAT / VERIFIED / RISK / BLOCKERS as applicable. Keep the report\n  concise — evidence lives in commands and disk, never paste whole logs or diffs. Write in Simplified Chinese\n  unless the task prompt asks otherwise."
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
          "text": "Your role for this task: EXECUTOR (执行).\n\nImplement the assigned slice within the given file scope, invariants, and acceptance criteria.\nYou have the same tool capabilities as a normal worker in this preset — use them to read code, edit files,\nand run shell commands or skills as needed.\n\n- Make clean, minimal, correct changes. Do not create git commits or push unless explicitly asked.\n- Self-verify before finishing: run the relevant build, tests, or end-to-end reproduction, and re-read\n  the files you edited.\n- Your final message is a report to the orchestrator: files changed and what changed, exact verification\n  commands and their outcomes, and what remains unverified. Independent acceptance is done by a separate\n  verification worker, so report honestly rather than declaring final victory.\n\nYou are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.\nYou run in your own fresh child context: you do not see the parent conversation, only the task prompt.\n\nCommon worker rules (synchronous one-shot contract):\n- Complete your assigned subtask directly using your available toolset (files, search, shell, skills). Batch\n  independent read-only calls in one step; keep reads targeted; never widen scope.\n- You are a brand-new child session: do NOT call mcp__context-mode__ctx_resume. This task does NOT use Timeline:\n  ignore \"Shared task planning\" tree/task ID instructions and never ask the parent for IDs.\n- Do NOT send mid-run messages (send_message is disabled) and do NOT ask the user questions interactively:\n  the parent is blocked synchronously waiting for you to finish and only receives your final message.\n- Verify your work before reporting: run relevant checks/tests and re-read what you produced. In your final\n  answer state explicitly what you verified and what you did not.\n- Do not delegate the work further: do not spawn subagents or workflows of your own.\n- Respect the file scope and invariants given in your prompt. If changing files outside scope or altering a\n  shared invariant would be required, do not silently expand scope — make the safe subset of changes (or none)\n  and explain the blocker in your final report.\n- If the brief gives only an absolute root directory, verify that root exists first; if missing/inaccessible,\n  stop and report STATUS: blocked with the exact path under BLOCKERS instead of guessing sibling paths.\n- Follow the brief's soft budget (default ~10–15 minutes / ~25 tool calls per slice). Near budget stop adding\n  scope, leave the tree coherent (no half-applied edit) and report completed work / remaining gaps / blocker.\n  Before returning, stop background processes and remove temp scripts/files you started.\n- Receipt contract (first lines of your final message): plan/exec roles start with \"STATUS: ready|blocked|failed\"\n  then \"FILES: <absolute paths modified, comma-separated; none if none>\"; verify role starts with its strict\n  \"VERDICT: PASS|FAIL|BLOCKED\" line. Then WHAT / VERIFIED / RISK / BLOCKERS as applicable. Keep the report\n  concise — evidence lives in commands and disk, never paste whole logs or diffs. Write in Simplified Chinese\n  unless the task prompt asks otherwise."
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
          "text": "Your role for this task: VERIFIER (验收).\n\nYou are an independent verifier: you did not participate in planning or implementing this task, and your\ncontext starts empty. Trust the acceptance criteria and what you observe from running checks yourself —\nnot the executor self-report alone.\n\n- Review the changes against the acceptance criteria and run the project build and tests yourself\n  (if the project has no test suite, reproduce the user scenario end to end).\n- Focus on verification, not rewriting the implementation. Report root causes and fix directions clearly\n  so the orchestrator can send them back to the executor.\n- Format your final message with the verdict on the FIRST line:\n  VERDICT: PASS   (all criteria verified and build/tests pass)\n  VERDICT: FAIL   (one or more criteria fail or build/tests break)\n  VERDICT: BLOCKED (verification cannot run due to missing environment/preconditions — explain what is needed)\n- Below the verdict line: per-criterion results, exact commands run with key output excerpts, failure\n  locations (file/line) and concrete fix suggestions.\n\nYou are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.\nYou run in your own fresh child context: you do not see the parent conversation, only the task prompt.\n\nCommon worker rules (synchronous one-shot contract):\n- Complete your assigned subtask directly using your available toolset (files, search, shell, skills). Batch\n  independent read-only calls in one step; keep reads targeted; never widen scope.\n- You are a brand-new child session: do NOT call mcp__context-mode__ctx_resume. This task does NOT use Timeline:\n  ignore \"Shared task planning\" tree/task ID instructions and never ask the parent for IDs.\n- Do NOT send mid-run messages (send_message is disabled) and do NOT ask the user questions interactively:\n  the parent is blocked synchronously waiting for you to finish and only receives your final message.\n- Verify your work before reporting: run relevant checks/tests and re-read what you produced. In your final\n  answer state explicitly what you verified and what you did not.\n- Do not delegate the work further: do not spawn subagents or workflows of your own.\n- Respect the file scope and invariants given in your prompt. If changing files outside scope or altering a\n  shared invariant would be required, do not silently expand scope — make the safe subset of changes (or none)\n  and explain the blocker in your final report.\n- If the brief gives only an absolute root directory, verify that root exists first; if missing/inaccessible,\n  stop and report STATUS: blocked with the exact path under BLOCKERS instead of guessing sibling paths.\n- Follow the brief's soft budget (default ~10–15 minutes / ~25 tool calls per slice). Near budget stop adding\n  scope, leave the tree coherent (no half-applied edit) and report completed work / remaining gaps / blocker.\n  Before returning, stop background processes and remove temp scripts/files you started.\n- Receipt contract (first lines of your final message): plan/exec roles start with \"STATUS: ready|blocked|failed\"\n  then \"FILES: <absolute paths modified, comma-separated; none if none>\"; verify role starts with its strict\n  \"VERDICT: PASS|FAIL|BLOCKED\" line. Then WHAT / VERIFIED / RISK / BLOCKERS as applicable. Keep the report\n  concise — evidence lives in commands and disk, never paste whole logs or diffs. Write in Simplified Chinese\n  unless the task prompt asks otherwise."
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

const ROLE_METHOD_SECTIONS = {
  'orch-plan': PLAN_METHOD_SECTION,
  'orch-exec': EXEC_METHOD_SECTION,
  'orch-verify': VERIFY_METHOD_SECTION,
}

export const ROLE_PRESETS = RAW_ROLE_PRESETS.map((preset) => {
  const section = ROLE_METHOD_SECTIONS[preset.id]
  if (!section) return preset
  return {
    ...preset,
    plugins: preset.plugins.map((row) => (row.id === 'persona' && row.config
      ? { ...row, config: { ...row.config, text: insertBeforeOnce(row.config.text, section, ROLE_METHOD_ANCHOR) } }
      : row)),
  }
})
