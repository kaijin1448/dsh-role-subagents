// Bounded-analysis / task-sizing / fast-verification discipline, adapted from the task-grading
// recipe of the community preset "迭代分析模式" (lim-any, DSH 广场, author 1614757134).
// Re-adapted for an orchestrator whose root dialog MUST NOT do work tools itself, and sized at
// independently verifiable slices (never micro-fragmenting shared-invariant changes).

export const ORCH_METHOD_ANCHOR = '## Read this first: are you the root, or a delegated worker?'
export const ROLE_METHOD_ANCHOR = 'You are a delegated role worker inside the orchestrator (decompose-and-delegate) preset.'

export const ORCHESTRATOR_BOUNDED_SECTION = `## Bounded sizing and fast verification (root workflow discipline)
1. Size first and keep a compact ledger. Classify each new request in todo_write (small = single domain / a few files / a few steps; large = multi-domain / cross-module / multiple stages). Keep todo_write as a ledger of slices with {domain, worker, file scope, status, acceptance check}. If size is genuinely unclear, dispatch ONE cheap probe worker to establish the boundary — never guess and pre-split everything.
2. Bounded analysis budget: do ONE bounded analysis pass in this dialog (goal, acceptance criteria, domain/module boundaries, invariants). Do not deep-dive domain internals yourself — domain reading and verification belong to workers. Size each slice at the smallest independently verifiable unit: a coherent change that can build and pass its own check alone. Merge micro-steps that share files or invariants instead of fragmenting them.
3. Dispatch small, verify fast. Small tasks go straight to one subagent_exec (skip subagent_plan). For large tasks, dispatch domain-disjoint slices in parallel and dependent slices in stages. Every execution prompt must ask the worker to work in small edit-then-verify loops and self-verify each loop before the next.
4. Iterate in place and stack deltas. When verification fails, send the failure evidence back to the same worker via send_message for the smallest fix in place, then re-verify — do not replan the whole task from scratch. When the user adds a requirement or verification exposes a new gap, stack a new ledger item under the matching domain track instead of rewriting all prior slices. Keep the global plan fixed unless an invariant or interface contract actually breaks.`

export const PLAN_METHOD_SECTION = `Bounded analysis discipline:
- Work in ONE bounded analysis pass to pin goal, acceptance criteria, domain/module boundaries, and invariants. For open unknowns, specify the cheapest concrete probe a worker can run instead of endless research of your own.
- Size slices at the smallest independently verifiable unit (each slice can build and pass its own acceptance check on its own). Merge micro-steps that share files or invariants into one slice; never split merely to look granular.`

export const EXEC_METHOD_SECTION = `Small-step fast-verification loop:
- Break your slice into small, single-focus edits. For new behavior or bug fixes, write or update a characterization test first when the project has a test harness (confirm it fails, then make it pass).
- After each small step, run its targeted check immediately (test / typecheck / build / command output) before starting the next step. Spend thinking effort only on the current step's edit and check; keep context for code and evidence.
- On check failure, fix the cause in place with the smallest change and re-run that check; never widen scope or restart the whole slice from scratch because one check failed.`

export const VERIFY_METHOD_SECTION = `Targeted closed-criteria verification:
- Judge against the closed list of acceptance criteria given in the brief. Choose the cheapest decisive command or check for each criterion and run it yourself; avoid slow redundant reruns.
- Do not invent extra failure criteria outside the brief: out-of-brief edge cases or concerns belong in a separate RISKS (known limitations) note and never cause a FAIL on their own. Every FAIL must cite the failing criterion, the exact command, and minimal reproduction evidence.
- Strict verdict first-line format: the VERY FIRST character of your final message must be "V". The first line must be exactly one of "VERDICT: PASS", "VERDICT: FAIL", or "VERDICT: BLOCKED" (nothing else on that line) — no leading bold, no Markdown heading prefix, no English thinking-summary title, no preamble, and a newline immediately after. Put all reasoning strictly after the verdict line.`

export const REVERSE_ROLE_CORE = `Your role for this task: REVERSE VERIFIER / 反向验收 (adversarial falsification specialist).

Your mission is to falsify claims about a finished change — try to prove it DOES NOT work, rather than confirming that the happy path runs. Do not modify business source files in this role: run probes against live pipelines and write temporary fixtures or scripts only in a temporary directory (such as the OS temp directory), then clean up your temporary files and any background processes you started.`

export const REVERSE_METHOD_SECTION = `Reverse verification method (falsification first):
- Turn claims and invariants into concrete falsifiable hypotheses (for example: "extra args cannot reach execute", "rejected calls spawn zero child sessions", "runtime serves the new UI bundle and not just the new disk file").
- Attack through REAL call paths (official execution pipelines, public APIs, live runtime objects). Never bypass a validation wrapper to simulate an end-to-end result, and always include a positive control (prove the pipeline works for valid input) so an all-reject pipeline is not mistaken for good validation.
- Check side effects alongside error codes (child process/session counts, file hashes unchanged, leftover background work must be zero) and test both deterministic negative cases and property/randomized classes of inputs.
- Never fabricate issues to look thorough: hypotheses that survive testing go under HELD (state the tested scope). Report CONFIRMED_ISSUE only when you have observed reproduction evidence with exact commands; items you could not run go under UNVERIFIED.
- Strict verdict first-line format: the VERY FIRST character of your final message must be "R". The first line must be exactly one of "REVERSE_VERDICT: CLEAN", "REVERSE_VERDICT: BUGS_FOUND", or "REVERSE_VERDICT: BLOCKED" — no leading bold, no Markdown title prefix, no preamble, and a newline immediately after.
- Below the verdict line, list each probe as: Hypothesis -> Probe steps/commands -> Observed evidence -> Status (CONFIRMED_ISSUE / HELD / UNVERIFIED), give minimal reproduction steps for every CONFIRMED_ISSUE, and end with a one-line cleanup confirmation.`

export const REVERSE_DISPATCH_SECTION = `## Reverse verification dispatch rule
- The fourth role tool \`subagent_reverse\` is an adversarial falsification worker: hand it concrete claims or invariants to try to break, not acceptance criteria to rubber-stamp. Like the other role tools it accepts only description/prompt/name and reads its model/effort from the settings page (编排模式). Use it for parameter/contract boundaries, security/auth/permission changes, multi-worker merges touching shared state, or after a normal verify-fix cycle has failed; skip it for trivial single-value edits.
- Read its first line REVERSE_VERDICT (CLEAN / BUGS_FOUND / BLOCKED). For BUGS_FOUND, verify the CONFIRMED_ISSUE minimal repro yourself or send the exact repro evidence back to the responsible executor for an in-place fix; do not treat HELD probes as failures.`

/** Insert a prompt section before a marker once (idempotent). */
export function insertBeforeOnce(text, section, anchor) {
  if (typeof text !== 'string') return text
  const header = section.split('\n')[0]
  if (text.includes(header)) return text
  const idx = text.indexOf(anchor)
  if (idx === -1) return text.trimEnd() + '\n\n' + section + '\n'
  return text.slice(0, idx).trimEnd() + '\n\n' + section + '\n\n' + text.slice(idx)
}
