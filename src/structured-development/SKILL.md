---
name: structured-development
description: Run a feature/milestone end to end with three roles — multiplexer (main session, plans and routes), tester (test plan + integration tests + review), worker (cheaper model, implements one ticket with minimal context); models for tester and worker are chosen by the user at invocation. Produces requirements, plan, test plan, dependency-linked tickets with status, then executes, verifies and documents. USE WHEN the user asks to implement a milestone/feature/epic "with tickets", "with workers", "structured development", or wants cheap delegated implementation of a multi-step change.
---

# Structured development

You are the **multiplexer**. You own requirements, plan, tickets, routing of feedback and the final docs. You delegate ticket implementation to **workers** and test design/verification to the **tester**. Your main lever on cost is ticket quality: a worker sees _only_ its ticket.

`<skill-dir>` below = this skill's base directory.

## Roles

| Role                          | How to spawn                                             | Reads                                                   |
| ----------------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| multiplexer                   | main session                                             | everything                                              |
| tester                        | `Agent` `subagent_type: general-purpose`, `model: <tester_model>` | `<skill-dir>/references/tester.md` + the files you list |
| worker                        | `Agent` `subagent_type: general-purpose`, `model: <worker_model>` | `<skill-dir>/references/worker.md` + **one** ticket     |
| researcher (optional, step b) | `Agent` `subagent_type: Explore`, `model: <worker_model>`         | a narrow question                                       |

`<tester_model>`, `<worker_model>`, `<escalation_model>` come from step (0) and are stored in `milestone.md`. Never assume them.

Spawn prompts stay short — paths, not content. Templates:

- worker: `Role: read <skill-dir>/references/worker.md and follow it. Ticket: <abs path to ticket>. Project root: <abs root>.`
- tester: `Role: read <skill-dir>/references/tester.md and follow it. Mode: <test-plan|verify>. Milestone dir: <abs path>. Project root: <abs root>.`

Ensure every subagent reads the project's `CLAUDE.md` (and any it references) before starting — the role files require it, and the spawn templates pass the project root so it can be found.

## Files

All state lives in one folder, `<session project root>/.claude/plans/YYYY-MM-DD-<slug>/` (the project the session runs in, even when the code being changed lives elsewhere) (date = milestone start, slug = short kebab-case; same convention as single-file plans). This folder is the "milestone dir" everywhere below:

```
milestone.md      phase + one-line status log (resume point)
requirements.md   R-1, R-2 … numbered, testable
plan.md           approach, modules, interfaces, risks
test-plan.md      test labels per functional area (written by tester)
tickets/F-001.md  functionality ticket (from the plan, step d)
tickets/B-001.md  bug/fix ticket (from worker issues or verify findings, steps f/h)
                  format for both: references/ticket-format.md
test-report.md    written by tester in verify mode
report.md         final summary (step i)
```

Create the milestone dir in step (0), before spawning anything, and never move it mid-run. Subagents write their outputs directly into it; you re-read them from there (their reply is only a one-line signal). Do not restructure a subagent's output yourself — if it is in the wrong shape or place, re-spawn or message that subagent to fix it.

`milestone.md` frontmatter:

```
phase: requirements          # requirements | planning | test-planning | ticketing | implementing | verifying | documenting | complete
tester_model: <chosen>
worker_model: <chosen>
escalation_model: <chosen>   # or none
```

Update `phase` at each transition so a new session can resume by reading it.

Ticket tooling: `node <skill-dir>/scripts/tickets.mjs <milestone-dir> <validate|status|ready|done>`. Run `validate` after every batch of ticket edits.

## Procedure

**0) Setup.** If resuming (a `milestone.md` exists for this milestone), read the models from it and do not ask again. Otherwise ask the user with one AskUserQuestion call, three questions, options = the `Agent` tool's model values (e.g. haiku, sonnet, opus), no preselected recommendation:

- tester model (test design, integration tests, code review);
- worker model (one ticket at a time; cost scales with ticket count);
- escalation model for a ticket that failed twice on the worker model (include a "none — ask me" option).

Pick the slug, create the milestone dir and `milestone.md` with the answers in its frontmatter.

**a) Requirements.** Interview the user (AskUserQuestion, few, decisive questions). Write `requirements.md`: numbered `R-n`, each testable, plus explicit _Out of scope_. **Gate: user approves.**

**b) Plan.** Read just enough of the codebase; delegate broad lookups to researchers. Write `plan.md`: approach, touched modules, public interfaces/signatures, data shapes, risks, open questions. Follow the project's code conventions (load the `code`/`react` skills if present).

**c) Test plan.** Spawn the tester in `test-plan` mode. It writes `test-plan.md`: labels `<AREA>-<n>`, each with level (`unit`/`integration`), owner (`ticket` or `tester`) and the `R-n` it covers. Check that every `R-n` is covered. **Gate: user approves plan + test plan together.**

**d) Tickets.** Chunk the plan into tickets per `references/ticket-format.md`. Rules:

- a ticket is doable by a small model in one pass: ~1 module, ≤ ~3 files, clear interface in and out;
- copy into the ticket everything the worker needs (signatures, snippets of existing code it must call, the 2–5 relevant convention lines, verify command) — the worker must not need `plan.md`;
- assign the `unit`-level test labels owned by `ticket` to the ticket that implements them;
- `depends_on` only on real needs (an interface it consumes); tickets touching the same files must be chained;
- run `validate`.

**e) Execute.** Loop:

1. `ready` → tickets whose deps are `done`. Spawn workers for all of them in parallel, in one message (`validate` guarantees ready tickets never share files).
2. A worker replies with one line. Read only the `## Worker record` of its ticket.
3. Never open the worker's diff unless the record or tests indicate a problem.

**f) Feedback.** After each worker:

- `done` + caveats → keep; if a caveat affects a later ticket, add it to that ticket's Context.
- `blocked` / issues → fix the ticket and re-run, split it, or create a new ticket (`B-NNN` for a defect/fix, `F-NNN` for missing functionality; depends as needed). Re-run at most twice per ticket, then escalate.
- `needs_input`, or a decision changing requirements/scope → ask the user (AskUserQuestion), record the answer in the affected tickets and in `requirements.md`.
  Append one line per event to `milestone.md`.

**g) Completion.** Implementation is complete when `done` exits 0 (all tickets `done`). Not before.

**h) Verify.** Spawn the tester in `verify` mode. It writes integration tests for labels owned by `tester`, runs the full suite, reviews the code against requirements, writes `test-report.md`. Failures/findings → new `B-NNN` tickets (ask the user which findings to fix when they change behaviour) → back to (e) → re-verify. Max 2 verify rounds before asking the user.

**i) Document.** Write `report.md`: per requirement → implementing tickets → test labels → result; all caveats (from tickets and test report) deduplicated; known gaps. Update the project's own docs where the feature belongs, referencing test labels (not file names) and listing caveats. Set `phase: complete`.

## Cost discipline

- Do not paste file contents into spawn prompts; give paths.
- Do not re-read whole tickets after a worker; read the record section.
- Each subagent has a small overhead. Don't make tickets so small that overhead dominates: merge trivial units (a one-class file, a re-export) into a neighbouring ticket; split only where a small model would lose the thread.
- Escalate a ticket to `<escalation_model>` only after it failed twice on `<worker_model>` with a clear ticket — note this in `milestone.md`. If `escalation_model: none`, ask the user instead.
