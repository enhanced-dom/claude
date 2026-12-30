// One-shot installer: copies the template files that ship alongside this
// compiled file (see src/devcontainer, shipped to dist/devcontainer by
// postbuild) into the .devcontainer/ folder of the project this package is
// installed in.

import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import * as readline from 'readline/promises'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'

const SOURCE_DIR = path.dirname(fileURLToPath(import.meta.url))
const TARGET_DIR = path.join(process.cwd(), '.devcontainer')
const EXECUTABLE = new Set([
  'init-firewall.sh',
  'fix-host-docker-internal.sh',
  'fix-node-modules-perms.sh',
  'setup-node.sh',
  'setup-code-review-graph.sh',
])
// listed explicitly (not readdirSync(SOURCE_DIR)) because the compiled
// index.js/index.d.ts also live in this directory and must not be copied
const TEMPLATE_FILES = ['devcontainer.json', 'Dockerfile', ...EXECUTABLE]

// ponytail: "has its own package.json" is the workspace heuristic (works for
// npm/yarn/pnpm workspaces alike) instead of parsing each tool's workspace config
const SKIP_DIRS = new Set(['node_modules', '.git', '.devcontainer', 'dist', 'build', 'coverage'])

const findPackageDirs = (dir: string, depth = 3): string[] => {
  const found = fs.existsSync(path.join(dir, 'package.json')) ? [dir] : []
  if (depth === 0) return found
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && !entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name)) {
      found.push(...findPackageDirs(path.join(dir, entry.name), depth - 1))
    }
  }
  return found
}

const ENV_FILE = /^\.env(\..+)?$/

const findEnvFiles = (dir: string, depth = 3): string[] => {
  const found: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && ENV_FILE.test(entry.name)) {
      found.push(path.join(dir, entry.name))
    } else if (depth > 0 && entry.isDirectory() && !entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name)) {
      found.push(...findEnvFiles(path.join(dir, entry.name), depth - 1))
    }
  }
  return found
}

// blanks every .env found (root and subfolders) so container builds never see host secrets
const envMounts = (root: string) =>
  findEnvFiles(root).map((envPath) => {
    const rel = path.relative(root, envPath).split(path.sep).join('/')
    return `source=/dev/null,target=/workspace/${rel},type=bind`
  })

// Docker local-volume names must start with an alphanumeric char (regex
// [a-zA-Z0-9][a-zA-Z0-9_.-]*) — a scoped package name like "@foo/bar"
// sanitizes to a leading "-" otherwise, which docker rejects outright.
const volumeSlug = (root: string) => {
  let projectName = path.basename(root)
  try {
    projectName = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name ?? projectName
  } catch {
    // no root package.json, fall back to the folder name
  }
  return projectName.replace(/[^a-zA-Z0-9-]/g, '-').replace(/^[^a-zA-Z0-9]+/, '')
}

const nodeModulesMounts = (root: string) => {
  const slug = volumeSlug(root)
  return findPackageDirs(root).map((dir) => {
    const rel = path.relative(root, dir).split(path.sep).join('/')
    const target = rel ? `/workspace/${rel}/node_modules` : '/workspace/node_modules'
    const suffix = rel ? rel.replace(/\//g, '-') : 'root'
    return `source=${slug}-node-modules-${suffix},target=${target},type=volume`
  })
}

// code-review-graph's installer creates a project-root .venv and
// .code-review-graph/graph.db on the host (see src/code-review-graph/index.ts).
// Neither can be shared: the .venv's macOS Mach-O python/pip fail with no
// readable error when exec'd in the Linux container, and graph.db stores
// absolute paths, which differ between the host checkout and /workspace (a
// rebuild on either side breaks the other). Give each its own volume, same as
// node_modules, so the container gets its own venv and graph.
const codeReviewGraphMounts = (root: string) => [
  `source=${volumeSlug(root)}-venv-root,target=/workspace/.venv,type=volume`,
  `source=${volumeSlug(root)}-code-review-graph-root,target=/workspace/.code-review-graph,type=volume`,
]

// Only for code-review-graph: selected in this run (it may run after
// devcontainer, so .mcp.json can't tell yet), or installed by an earlier run.
const usesCodeReviewGraph = (root: string, configs: string[]) => {
  if (configs.includes('code-review-graph')) return true
  try {
    return fs.readFileSync(path.join(root, '.mcp.json'), 'utf8').includes('code-review-graph')
  } catch {
    return false
  }
}

// Only the project root gets bind-mounted into the container. A dependency
// pinned to a local path outside it (e.g. "@enhanced-dom/lint":
// "/Users/x/enhanced-dom/lint/dist/foo.tgz") resolves fine on the host but
// is ENOENT inside the container unless that path is mounted too — so mount
// the containing directory of every such local-path dependency we find.
const LOCAL_DEP_PATH = /^(?:file:)?(\/|\.\.?\/|~\/)/

const localDependencyMounts = (root: string) => {
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {}
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  } catch {
    return []
  }

  const specs = [...Object.values(pkg.dependencies ?? {}), ...Object.values(pkg.devDependencies ?? {})]

  const dirs = new Set<string>()
  for (const spec of specs) {
    if (!LOCAL_DEP_PATH.test(spec)) continue
    const raw = spec.replace(/^file:/, '').replace(/^~(?=\/|$)/, os.homedir())
    const abs = path.isAbsolute(raw) ? raw : path.resolve(root, raw)
    if (abs === root || abs.startsWith(root + path.sep)) continue // already covered by the workspace mount
    if (!fs.existsSync(abs)) continue
    dirs.add(fs.statSync(abs).isDirectory() ? abs : path.dirname(abs))
  }

  return [...dirs].map((dir) => `source=${dir},target=${dir},type=bind,readonly`)
}

// `code` is often not on PATH on macOS unless "Install 'code' command" was run
const CODE_CLIS = ['code', '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code']

const listHostExtensions = (): string[] => {
  for (const cli of CODE_CLIS) {
    try {
      return execFileSync(cli, ['--list-extensions'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    } catch {
      // try next candidate
    }
  }
  return []
}

// remote-* extensions run on the host UI side only; installing them in the container is meaningless
const isContainerCandidate = (id: string) => !id.toLowerCase().startsWith('ms-vscode-remote.')

type SettingsType = Record<string, unknown>

const FORMATTER_KEY = 'editor.defaultFormatter'
const LANGUAGE_BLOCK = /^\[.+\]$/
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g
const STRING_OR_TRAILING_COMMA = /("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g

const isSettings = (value: unknown): value is SettingsType => typeof value === 'object' && value !== null && !Array.isArray(value)

// VS Code settings are JSONC; comments go first so a comment between a trailing comma and its bracket is handled
const parseJsonc = (text: string): unknown =>
  JSON.parse(
    text
      .replace(STRING_OR_COMMENT, (_match, str: string | undefined) => str ?? '')
      .replace(STRING_OR_TRAILING_COMMA, (_match, str: string | undefined) => str ?? ''),
  )

const userSettingsPath = () => {
  const configDir =
    process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : process.platform === 'win32'
        ? (process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'))
        : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'))
  return path.join(configDir, 'Code', 'User', 'settings.json')
}

const readSettings = (file: string): SettingsType => {
  if (!fs.existsSync(file)) return {}
  try {
    const parsed = parseJsonc(fs.readFileSync(file, 'utf8'))
    return isSettings(parsed) ? parsed : {}
  } catch {
    console.warn(`Could not parse ${file}, ignoring its formatter settings`)
    return {}
  }
}

// Host user settings already apply inside the container; only the formatter extensions they name must be installed there
const formatterExtensions = (root: string): string[] => {
  const formatters = new Set<string>()
  for (const settings of [readSettings(userSettingsPath()), readSettings(path.join(root, '.vscode', 'settings.json'))]) {
    for (const [key, value] of Object.entries(settings)) {
      const formatter = key === FORMATTER_KEY ? value : LANGUAGE_BLOCK.test(key) && isSettings(value) ? value[FORMATTER_KEY] : undefined
      if (typeof formatter === 'string') formatters.add(formatter)
    }
  }
  return [...formatters]
}

const pickExtensions = async (included: string[]): Promise<string[]> => {
  const known = new Set(included.map((id) => id.toLowerCase()))
  const candidates = listHostExtensions().filter((id) => isContainerCandidate(id) && !known.has(id.toLowerCase()))
  if (candidates.length === 0) return []
  if (!process.stdin.isTTY) {
    console.log('Non-interactive shell: skipping host extension selection.')
    return []
  }

  if (included.length > 0) console.log(`\nFormatters from host settings (always included): ${included.join(', ')}`)
  console.log('\nExtensions installed in host VS Code:')
  candidates.forEach((id, index) => console.log(`  ${index + 1}. ${id}`))

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  // Ctrl-D closes stdin and rejects the pending question: treat it as "none"
  const answer = await rl.question('Add to devcontainer (numbers separated by space/comma, "all", empty for none): ').then(
    (text) => text.trim(),
    () => '',
  )
  rl.close()

  if (/^all$/i.test(answer)) return candidates
  const picked = new Set<string>()
  for (const token of answer.split(/[\s,]+/).filter(Boolean)) {
    const id = candidates[Number(token) - 1]
    if (id) picked.add(id)
    else console.warn(`Ignoring "${token}" (not a listed number)`)
  }
  return [...picked]
}

export const install = async ({ force, configs }: { force: boolean; configs: string[] }) => {
  // postCreateCommand's npm install reruns this in the container, where host settings and the `code` CLI are absent: a rewrite would empty the extensions list
  if (process.env.DEVCONTAINER) {
    console.log('Inside devcontainer: leaving .devcontainer untouched.')
    return
  }
  fs.mkdirSync(TARGET_DIR, { recursive: true })

  for (const name of TEMPLATE_FILES) {
    const filePath = path.join(TARGET_DIR, name)
    if (fs.existsSync(filePath) && !force) {
      console.log(`Skipping ${name} (already exists, use --force to overwrite)`)
      continue
    }
    if (name === 'devcontainer.json') {
      const config = JSON.parse(fs.readFileSync(path.join(SOURCE_DIR, name), 'utf8'))
      config.mounts = config.mounts.filter((mount: string) => !mount.includes('target=/workspace/.env'))
      config.mounts.push(...envMounts(process.cwd()), ...nodeModulesMounts(process.cwd()), ...localDependencyMounts(process.cwd()))
      if (usesCodeReviewGraph(process.cwd(), configs)) {
        config.mounts.push(...codeReviewGraphMounts(process.cwd()))
        config.postCreateCommand += ' && /usr/local/bin/setup-code-review-graph.sh'
      }
      const formatters = formatterExtensions(process.cwd())
      config.customizations.vscode.extensions = [...formatters, ...(await pickExtensions(formatters))]
      fs.writeFileSync(filePath, JSON.stringify(config, null, 4) + '\n')
    } else {
      fs.copyFileSync(path.join(SOURCE_DIR, name), filePath)
    }
    if (EXECUTABLE.has(name)) fs.chmodSync(filePath, 0o755)
    console.log(`Wrote ${path.join('.devcontainer', name)}`)
  }

  console.log('\nDone. Open this project in VS Code and "Reopen in Container".')
}
