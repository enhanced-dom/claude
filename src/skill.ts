// Shared by the skill installers: where CLAUDE.md and skills live, the
// marked rule block each installer adds to CLAUDE.md, and writing the skill
// files themselves.

import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'

// Global CLAUDE.md already lives inside ~/.claude, so the skill sits right
// next to it there. Local CLAUDE.md lives at the project root, so its skill
// goes into the project's own .claude/ folder instead of littering the root.
export const claudeMdPath = (isGlobal: boolean) =>
  isGlobal ? path.join(os.homedir(), '.claude', 'CLAUDE.md') : path.join(process.cwd(), 'CLAUDE.md')
export const claudeSubdir = (isGlobal: boolean) => (isGlobal ? path.join(os.homedir(), '.claude') : path.join(process.cwd(), '.claude'))
export const skillDir = (isGlobal: boolean, name: string) => path.join(claudeSubdir(isGlobal), 'skills', name)

// Appends ruleBlock to CLAUDE.md unless ruleStart (its opening marker) is
// already there, so re-running an installer never duplicates its rule.
export const ensureRuleInClaudeMd = (isGlobal: boolean, ruleStart: string, ruleBlock: string) => {
  const mdPath = claudeMdPath(isGlobal)
  const contents = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : ''
  if (contents.includes(ruleStart)) return
  const separator = contents.trim().length > 0 ? '\n\n' : ''
  fs.writeFileSync(mdPath, contents.replace(/\n*$/, '') + separator + ruleBlock)
}

// Writes a single-file skill: SKILL.md made of frontmatter + body.
export const writeSkillMd = ({ isGlobal, force, name, content }: { isGlobal: boolean; force: boolean; name: string; content: string }) => {
  const dest = path.join(skillDir(isGlobal, name), 'SKILL.md')
  if (fs.existsSync(dest) && !force) {
    console.log(`${path.relative(process.cwd(), dest)} already exists — skipping (use --force to overwrite).`)
    return
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, content)
  console.log(`Wrote ${path.relative(process.cwd(), dest)}`)
}

// Copies a skill that ships as-is (own frontmatter, companion files) from
// sourceDir into the skill folder, keeping each file's relative path.
export const copySkillFiles = ({
  isGlobal,
  force,
  name,
  sourceDir,
  files,
}: {
  isGlobal: boolean
  force: boolean
  name: string
  sourceDir: string
  files: string[]
}) => {
  const dest = skillDir(isGlobal, name)
  for (const file of files) {
    const filePath = path.join(dest, file)
    if (fs.existsSync(filePath) && !force) {
      console.log(`Skipping ${path.relative(process.cwd(), filePath)} (already exists, use --force to overwrite)`)
      continue
    }
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.copyFileSync(path.join(sourceDir, file), filePath)
    console.log(`Wrote ${path.relative(process.cwd(), filePath)}`)
  }
}
