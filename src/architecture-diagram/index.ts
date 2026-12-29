// One-shot installer: drops the architecture-diagram Claude Code Skill
// (conventions for hand-authored SVG box+arrow diagrams, see
// ArchitectureDiagram.md shipped alongside this file by postbuild) into
// .claude/skills/, and points CLAUDE.md at it so it loads only when a
// diagram is actually being drawn instead of on every session.

import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

import { ensureRuleInClaudeMd, writeSkillMd } from '../skill'

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url))
const SKILL_NAME = 'architecture-diagram'

const SKILL_DESCRIPTION =
  'Conventions for hand-authored SVG architecture diagrams (grouped boxes + arrows) — structure, padding, color, and arrow routing/labeling. USE WHEN creating, editing, or reviewing an architecture diagram.'

const skillFrontmatter = () => `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

`

const RULE_START = '<!-- #region @enhanced-dom/claude - architecure-diagram -->'
const RULE_END = '<!-- #endregion @enhanced-dom/claude - architecure-diagram -->'

const RULE_BLOCK = `${RULE_START}
## Architecture diagrams

**Whenever an architecture diagram is required** (creating, editing, or reviewing a hand-authored SVG box+arrow diagram), use the \`architecture-diagram\` skill for the conventions on structure, padding, color, and arrow routing.
${RULE_END}
`

export const install = ({ global, force }: { global: boolean; force: boolean }) => {
  const body = fs.readFileSync(path.join(SOURCE_DIR, 'ArchitectureDiagram.md'), 'utf8')
  writeSkillMd({ isGlobal: global, force, name: SKILL_NAME, content: skillFrontmatter() + body })
  ensureRuleInClaudeMd(global, RULE_START, RULE_BLOCK)
}
