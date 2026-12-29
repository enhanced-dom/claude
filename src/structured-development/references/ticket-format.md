# Ticket format

One file per ticket: `tickets/F-001.md` (functionality, from the plan) or `tickets/B-001.md` (bug/fix, from worker issues or verify findings). Numbering is per prefix, 3 digits. Frontmatter is flat; lists are inline `[a, b]`.

```markdown
---
id: F-003
title: Convert between length units
status: todo
depends_on: [F-001]
touches: [src/length.ts, src/length.test.ts]
test_labels: [LENGTH-1, LENGTH-2]
verify: npx vitest run src/length.test.ts
---

## Goal
One or two sentences: what exists after this ticket that did not before.

## Context
Only what the worker needs. Exact signatures to implement or call, relevant
snippets of existing code, data shapes, the few project conventions that apply.

## Acceptance criteria
- [ ] observable, checkable statements

## Tests
- LENGTH-1: ensure meters convert to feet with 4-decimal precision
- LENGTH-2: ensure unknown unit throws UnitError

## Out of scope
What the worker must not do (refactors, other files, other tickets' work).

## Worker record
<!-- filled by the worker -->
### Changes
### Caveats
### Issues
```

## Fields
- `status`: `todo` → `in_progress` → `done` | `blocked` | `needs_input`. Only the multiplexer resets to `todo`.
- `depends_on`: ticket ids that must be `done` first. No cycles.
- `touches`: files the worker may create/modify. Used to detect parallel conflicts.
- `test_labels`: labels from `test-plan.md` this ticket implements (unit level). May be empty.
- `verify`: one shell command that must pass for the ticket to be `done`.

## Worker record semantics
- **Changes**: files + one line each.
- **Caveats**: pitfalls, assumptions, edge cases not covered, things a later reader must know. These end up in docs.
- **Issues**: problems that need the multiplexer (spec gap, contradiction, missing dependency, needed change outside `touches`). Non-empty Issues with `done` is allowed if the issue is non-blocking.
