// One-shot installer: drops the agent Claude Code Skill (general agent
// collaboration conventions — task delegation, verbosity, work flow; see
// Agent.md shipped alongside this file by postbuild) into .claude/skills/,
// and points CLAUDE.md at it so it loads only when agent collaboration is
// actually relevant instead of on every session.

import * as fs from 'fs'
import * as path from 'path'
import { fileURLToPath } from 'url'

import { ensureRuleInClaudeMd, writeSkillMd } from '../skill'

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url))
const SKILL_NAME = 'agent'

const SKILL_DESCRIPTION =
  'Conventions for general agent collaboration — delegating tasks to sub-agents, verbosity, and work flow (persisting plans, locating CLAUDE_CONFIG_DIR). USE WHEN delegating to sub-agents, deciding how verbose to be, or planning work.'

const skillFrontmatter = () => `---
name: ${SKILL_NAME}
description: ${SKILL_DESCRIPTION}
---

`

const RULE_START = '<!-- #region @enhanced-dom/claude - agent -->'
const RULE_END = '<!-- #endregion @enhanced-dom/claude - agent -->'

const RULE_BLOCK = `${RULE_START}
## Agent collaboration

**Whenever delegating to sub-agents, deciding how verbose to be, or planning work**, use the \`agent\` skill for this project's conventions.
${RULE_END}
`

export const install = ({ global, force }: { global: boolean; force: boolean }) => {
  const body = fs.readFileSync(path.join(SOURCE_DIR, 'Agent.md'), 'utf8')
  writeSkillMd({ isGlobal: global, force, name: SKILL_NAME, content: skillFrontmatter() + body })
  ensureRuleInClaudeMd(global, RULE_START, RULE_BLOCK)
}
