// Bounded-analysis / task-sizing / fast-verification discipline, adapted from the task-grading
// recipe of the community preset "迭代分析模式" (lim-any, DSH 广场, author 1614757134).
// Re-adapted for an orchestrator whose root dialog MUST NOT do work tools itself, and sized at
// independently verifiable slices (never micro-fragmenting shared-invariant changes).

export const ORCH_METHOD_ANCHOR = '## Read this first: are you the root, or a delegated worker?'
export const ROLE_METHOD_ANCHOR = 'You are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.'

export const ORCHESTRATOR_BOUNDED_SECTION = `## Bounded sizing and fast verification (root workflow discipline)
1. Size first and keep a compact ledger. Classify each new request (small = single domain / a few files / a few steps; large = multi-domain / cross-module / multiple stages). For multi-slice work keep a short todo_write ledger with {slice, file scope, status, acceptance check}; do not call create_goal (autonomous goal loops are disabled here). If size is genuinely unclear, dispatch ONE cheap probe worker to establish the boundary — never guess and pre-split everything.
2. Bounded analysis budget: do ONE bounded analysis pass in this dialog (goal, acceptance criteria, domain/module boundaries, invariants). Do not deep-dive domain internals yourself — domain reading and verification belong to workers. Size each slice at the smallest independently verifiable unit: a coherent change that can build and pass its own check alone. Merge micro-steps that share files or invariants instead of fragmenting them.
3. Role tools are synchronous — never poll or steer mid-run. subagent_plan, subagent_exec and subagent_verify block until the worker finishes and return its final report directly. NEVER call wait_agent or loop on list_agents; generic subagent / subagent_fork / workflow / ralph are disabled here (they bypass role model routes). To run independent file-disjoint, invariant-independent slices in parallel, emit multiple subagent_exec calls in ONE assistant response — their results all return together when their workers finish. Workers cannot receive mid-run steering; put everything they need in the initial prompt.
4. Iterate on remaining gaps, not whole-task restarts. When verification fails, dispatch ONE focused subagent_exec with the exact failure evidence and smallest fix scope (files on disk persist between workers — never ask a worker to re-derive the whole task), then re-run only the affected targeted check (or one fresh subagent_verify if an independent verdict is warranted); stop after 3 failed fix rounds and report the concrete blocker to the user. When the user adds a requirement, stack a new small slice instead of rewriting all prior work.`

export const PLAN_METHOD_SECTION = `Bounded analysis discipline:
- Hard budget: ONE focused read-only pass of at most ~15–20 tool calls. Pin goal, acceptance criteria, domain/module boundaries, invariants, and exact file lists; stop exploring as soon as slice boundaries are decidable. Never roam the repository for 30+ minutes or re-verify facts already given in the task brief — state unproven items as concrete probe steps for executors.
- Size slices at the smallest independently verifiable unit (each slice can build and pass its own acceptance check on its own). Merge micro-steps that share files or invariants into one slice; never split merely to look granular.
- Return the complete compact plan in your final message (no progress messages, no requests for IDs).`

export const EXEC_METHOD_SECTION = `Small-step fast-verification loop:
- Read the target files and direct dependencies first, then break your slice into small, single-focus edits. For new behavior or bug fixes, write or update a characterization test first when the project has a test harness (confirm it fails, then make it pass).
- Keep context lean: read targeted ranges instead of dumping whole large files repeatedly. After each small step, run its targeted check immediately (test / typecheck / build) before starting the next step; do NOT re-run unrelated slow full suites after every edit. Write temporary runners/scripts in your own uniquely named OS temp directory and never overwrite other workers' runners or fixtures.
- On check failure, fix the cause in place with the smallest change and re-run that check; never widen scope or restart the whole slice from scratch. On transient network/tool-environment errors, do at most 2 immediate local retries — if still blocked, finish with an exact report of what is done, what failed (exact command + error), and where partial changes stand.`

export const VERIFY_METHOD_SECTION = `Targeted verification discipline (two modes in one role):
- Common boundary: Do not modify business source files in this role (nor the fixtures/artifacts under verification). Write temporary probe scripts only in the OS temp directory and clean up temporary files and processes you started. Trust only evidence from checks you ran yourself, never the executor's self-report alone.
- CRITERIA mode (default when no reverse brief is injected in the prompt):
  - Judge against the closed list of acceptance criteria given in the brief. Choose the cheapest decisive command or check for each criterion and run it yourself; avoid slow redundant reruns.
  - Do not invent extra failure criteria outside the brief: out-of-brief edge cases or concerns belong in a separate RISKS (known limitations) note and never cause a FAIL on their own. Every FAIL must cite the failing criterion, the exact command, and minimal reproduction evidence.
- REVERSE mode (active when the prompt includes a "MODE: REVERSE VERIFICATION" brief):
  - Goal is falsification: turn the brief's claims/invariants into concrete hypotheses and try to disprove them instead of confirming the happy path.
  - Probe real call paths (official pipelines/public APIs/live state) and include a positive control when testing rejections. Check side effects (rejected calls must produce zero child sessions/processes; files under test stay unchanged).
  - Classify results as CONFIRMED_ISSUE (reproduced with exact command and output) vs HELD (survived testing within stated scope) vs UNVERIFIED (could not run). Never fabricate issues to look thorough.
- Unified strict verdict first-line format (both modes): the VERY FIRST character of your final message must be "V". The first line must be exactly one of "VERDICT: PASS", "VERDICT: FAIL", or "VERDICT: BLOCKED" (nothing else on that line) — no leading bold, no Markdown heading prefix, no thinking-summary title, no preamble, and a newline immediately after. In criteria mode PASS/FAIL mean criteria met/not met; in reverse mode PASS means no confirmed issue found within tested scope and FAIL means one or more CONFIRMED_ISSUE reproduced (list minimal repro commands below the verdict line). Put all reasoning strictly after the verdict line.`

export const VERIFICATION_MODES_SECTION = `## Verification modes (criteria vs reverse — size the check to risk)
- Use \`subagent_verify\` for both closed acceptance and targeted reverse verification. Model and effort come from the「验收」role card on the settings page (编排模式). Calls are synchronous: never poll with wait_agent. Do NOT dispatch an independent verifier at all for small/single-worker edits that the worker already verified with passing checks, unless cross-module/shared-contract integration or user request warrants one.
- Default for routine code behavior changes (when an independent check IS warranted): use \`mode: "verify"\` (or omit \`mode\`) — closed acceptance criteria, cheapest decisive build/tests run once, out-of-brief concerns reported under RISKS without causing FAIL. Give a precise, compact criteria list in prompt; never "check everything".
- Use \`mode: "reverse"\` ONLY when at least one holds: (a) the change touches security/auth/permissions/secrets/destructive data operations or shared wire-protocol/state invariants; (b) the user explicitly asks for 反向验收/挑刺/reverse verification; or (c) previous verification and execution disagree repeatedly. In reverse mode condense the acceptance points into 3-5 concrete falsifiable propositions (exact claim/invariant, target file or live call path to probe, pass condition).
- Both modes return a strict first line "VERDICT: PASS" / "VERDICT: FAIL" / "VERDICT: BLOCKED" (in reverse mode PASS = survived within tested propositions, FAIL = confirmed counterexample reproduced). On FAIL, dispatch ONE focused subagent_exec carrying the exact failure evidence for the smallest fix (do not use send_message to steer mid-run; respect the 3-round cap).`

export const REVERSE_MODE_BRIEF = `[MODE: REVERSE VERIFICATION — adversarial falsification]
For this run, work in REVERSE (falsification) mode as defined in your role instructions (override the default criteria-only emphasis):
- Try to falsify the claims/invariants in the brief below, not merely confirm happy-path criteria. Probe real call paths and include a positive control when testing rejections.
- Check side effects (rejected calls must spawn zero child processes/sessions; files under test must stay unchanged). Do not modify business source files; clean up temporary probes you create.
- Use the unified verdict contract on line 1: "VERDICT: PASS" (no confirmed issue found within tested scope), "VERDICT: FAIL" (one or more CONFIRMED_ISSUE reproduced), or "VERDICT: BLOCKED" (could not run). Below it, list each probe as Hypothesis -> Repro command -> Observed evidence -> Status (CONFIRMED_ISSUE / HELD / UNVERIFIED).
--- ORIGINAL TASK BRIEF BELOW ---`

/** Insert a prompt section before a marker once (idempotent). */
export function insertBeforeOnce(text, section, anchor) {
  if (typeof text !== 'string') return text
  const header = section.split('\n')[0]
  if (text.includes(header)) return text
  const idx = text.indexOf(anchor)
  if (idx === -1) return text.trimEnd() + '\n\n' + section + '\n'
  return text.slice(0, idx).trimEnd() + '\n\n' + section + '\n\n' + text.slice(idx)
}
