// One-shot installer: drops the code Claude Code Skill (best-practice
// conventions for general code — structure, styling, file layout, docs,
// testing; see Code.md shipped alongside this file by postbuild) into
// .claude/skills/, and points CLAUDE.md at it so it loads only when code is
// actually being written instead of on every session.

import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

import { ensureRuleInClaudeMd, writeSkillMd } from '../skill'

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url))
const SKILL_NAME = 'code'

const SKILL_DESCRIPTION =
  'Best-practice conventions for general code — structure (enums over magic strings/booleans), styling (CSS variables, no px), file/module boundaries, documentation, and test naming. USE WHEN writing, reviewing, or refactoring code.'

const skillFrontmatter = () => `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

`

const RULE_START = '<!-- #region @enhanced-dom/claude - code -->'
const RULE_END = '<!-- #endregion @enhanced-dom/claude - code -->'

const RULE_BLOCK = `${RULE_START}
## Code conventions

**Whenever writing, reviewing, or refactoring code**, use the \`code\` skill for this project's conventions on structure, styling, file/module boundaries, documentation, and testing.
${RULE_END}
`

export const install = ({ global, force }: { global: boolean; force: boolean }) => {
  const body = fs.readFileSync(path.join(SOURCE_DIR, 'Code.md'), 'utf8')
  writeSkillMd({ isGlobal: global, force, name: SKILL_NAME, content: skillFrontmatter() + body })
  ensureRuleInClaudeMd(global, RULE_START, RULE_BLOCK)
}
