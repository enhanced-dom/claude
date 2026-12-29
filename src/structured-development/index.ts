// One-shot installer: drops the structured-development Claude Code Skill
// (multiplexer/tester/worker workflow for milestones — SKILL.md, the role and
// ticket-format references, and the ticket CLI, all shipped alongside this
// file by postbuild) into .claude/skills/structured-development/, and points
// CLAUDE.md at it. Like teams-scrape, the payload has its own frontmatter and
// companion files, so it's copied as-is instead of synthesizing a SKILL.md.

import * as path from 'path'
import { fileURLToPath } from 'url'

import { copySkillFiles, ensureRuleInClaudeMd } from '../skill'

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url))
const PAYLOAD_FILES = ['SKILL.md', 'references/ticket-format.md', 'references/tester.md', 'references/worker.md', 'scripts/tickets.mjs']

const RULE_START = '<!-- #region @enhanced-dom/claude - structured-development -->'
const RULE_END = '<!-- #endregion @enhanced-dom/claude - structured-development -->'

const RULE_BLOCK = `${RULE_START}
## Structured development

**Whenever asked to implement a milestone, feature, or epic with tickets, workers, or "structured development"**, use the \`structured-development\` skill for the workflow on requirements, planning, ticketing, delegation, and verification. **Whenever an implementation looks complex** (many steps, several files or modules, worth splitting into tickets) and the user has not asked for the skill, ask whether to use the \`structured-development\` skill before starting.
${RULE_END}
`

export const install = ({ global, force }: { global: boolean; force: boolean }) => {
  copySkillFiles({ isGlobal: global, force, name: 'structured-development', sourceDir: SOURCE_DIR, files: PAYLOAD_FILES })
  ensureRuleInClaudeMd(global, RULE_START, RULE_BLOCK)
}
