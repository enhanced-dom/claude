// One-shot installer: drops the react Claude Code Skill (best-practice
// conventions for React code — structure, styling, file layout, docs,
// testing; see React.md shipped alongside this file by postbuild) into
// .claude/skills/, and points CLAUDE.md at it so it loads only when React
// code is actually being written instead of on every session.

import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

import { ensureRuleInClaudeMd, writeSkillMd } from '../skill'

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url))
const SKILL_NAME = 'react'

const SKILL_DESCRIPTION =
  'Best-practice conventions for React code — component/file structure, styling (CSS variables, no px), module boundaries, documentation, and test naming. USE WHEN writing, reviewing, or refactoring React components.'

const skillFrontmatter = () => `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

`

const RULE_START = '<!-- #region @enhanced-dom/claude - react -->'
const RULE_END = '<!-- #endregion @enhanced-dom/claude - react -->'

const RULE_BLOCK = `${RULE_START}
## React code

**Whenever writing, reviewing, or refactoring React code**, use the \`react\` skill for this project's conventions on component/file structure, styling, module boundaries, documentation, and testing.
${RULE_END}
`

export const install = ({ global, force }: { global: boolean; force: boolean }) => {
  const body = fs.readFileSync(path.join(SOURCE_DIR, 'React.md'), 'utf8')
  writeSkillMd({ isGlobal: global, force, name: SKILL_NAME, content: skillFrontmatter() + body })
  ensureRuleInClaudeMd(global, RULE_START, RULE_BLOCK)
}
