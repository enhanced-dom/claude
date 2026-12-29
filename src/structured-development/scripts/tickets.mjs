#!/usr/bin/env node
// Usage: node tickets.mjs <milestone-dir> <validate|status|ready|done>
// Exit codes: 0 ok, 1 validation errors / not all done, 2 usage error.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const STATUSES = ['todo', 'in_progress', 'done', 'blocked', 'needs_input']
const REQUIRED = ['id', 'title', 'status', 'depends_on', 'touches', 'test_labels', 'verify']
const SECTIONS = ['## Goal', '## Context', '## Acceptance criteria', '## Worker record']

const [dir, cmd] = process.argv.slice(2)
if (!dir || !['validate', 'status', 'ready', 'done'].includes(cmd)) {
  console.error('usage: tickets.mjs <milestone-dir> <validate|status|ready|done>')
  process.exit(2)
}
const ticketDir = join(dir, 'tickets')
if (!existsSync(ticketDir)) {
  console.error(`no tickets dir: ${ticketDir}`)
  process.exit(2)
}

// Minimal flat-YAML parser: `key: value` and inline `[a, b]` lists only.
const parseValue = (raw) => {
  const v = raw.replace(/\s+#.*$/, '').trim()
  if (v.startsWith('[') && v.endsWith(']')) {
    return v.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean)
  }
  return v.replace(/^["']|["']$/g, '')
}

const parse = (file) => {
  const text = readFileSync(join(ticketDir, file), 'utf8')
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) return { file, fm: {}, body: text, errors: ['missing frontmatter'] }
  const fm = {}
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([a-z_]+):\s*(.*)$/)
    if (kv) fm[kv[1]] = parseValue(kv[2])
  }
  return { file, fm, body: m[2], errors: [] }
}

// F-NNN = functionality (from the plan), B-NNN = bug/fix (from worker issues or verify findings).
const TICKET_FILE = /^[FB]-\d{3}\.md$/
const tickets = readdirSync(ticketDir).filter((f) => TICKET_FILE.test(f)).sort().map(parse)
const stray = readdirSync(ticketDir).filter((f) => f.endsWith('.md') && !TICKET_FILE.test(f))
const byId = new Map(tickets.map((t) => [t.fm.id, t]))

// A list field as an array, whether it is missing, a bare value or a list.
const list = (t, key) => [].concat(t?.fm[key] ?? [])
const deps = (id) => list(byId.get(id), 'depends_on')

const LIST_FIELDS = ['depends_on', 'touches', 'test_labels']

const ticketErrors = (t) => [
  ...t.errors,
  ...REQUIRED.filter((k) => !(k in t.fm)).map((k) => `missing field '${k}'`),
  ...(t.fm.id && `${t.fm.id}.md` !== t.file ? [`id '${t.fm.id}' does not match file name`] : []),
  ...(t.fm.status && !STATUSES.includes(t.fm.status) ? [`invalid status '${t.fm.status}'`] : []),
  ...LIST_FIELDS.filter((k) => k in t.fm && !Array.isArray(t.fm[k])).map((k) => `'${k}' must be an inline list`),
  ...list(t, 'depends_on')
    .filter((d) => !byId.has(d))
    .map((d) => `unknown dependency '${d}'`),
  ...SECTIONS.filter((s) => !t.body.includes(s)).map((s) => `missing section '${s}'`),
]

// Cycle detection (DFS).
const cycleErrors = () => {
  const errors = []
  const state = new Map()
  const visit = (id, path) => {
    if (state.get(id) === 'visiting') errors.push(`dependency cycle: ${[...path, id].join(' -> ')}`)
    if (state.has(id)) return
    state.set(id, 'visiting')
    deps(id)
      .filter((d) => byId.has(d))
      .forEach((d) => visit(d, [...path, id]))
    state.set(id, 'done')
  }
  for (const id of byId.keys()) visit(id, [])
  return errors
}

const reaches = (a, b, seen = new Set()) => {
  if (a === b) return true
  if (seen.has(a)) return false
  seen.add(a)
  return deps(a).some((d) => reaches(d, b, seen))
}

// Same file touched by two tickets without an ordering between them.
const unorderedTouchErrors = () => {
  const errors = []
  const all = [...byId.values()]
  all.forEach((a, i) => {
    for (const b of all.slice(i + 1)) {
      const shared = list(a, 'touches').filter((f) => list(b, 'touches').includes(f))
      if (shared.length && !reaches(a.fm.id, b.fm.id) && !reaches(b.fm.id, a.fm.id)) {
        errors.push(`${a.fm.id} and ${b.fm.id} both touch ${shared.join(', ')} but are not ordered by depends_on`)
      }
    }
  })
  return errors
}

const validate = () => [
  ...stray.map((f) => `${f}: ticket file name must be F-NNN.md or B-NNN.md`),
  ...tickets.flatMap((t) => ticketErrors(t).map((msg) => `${t.file}: ${msg}`)),
  ...cycleErrors(),
  ...unorderedTouchErrors(),
]

const errors = validate()
if (cmd === 'validate') {
  if (errors.length) {
    errors.forEach((e) => console.log(`ERROR ${e}`))
    process.exit(1)
  }
  console.log(`ok — ${tickets.length} tickets`)
  process.exit(0)
}
if (errors.length) {
  console.log(`warning: ${errors.length} validation error(s); run 'validate'`)
}

if (cmd === 'status') {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]))
  for (const t of tickets) {
    counts[t.fm.status] = (counts[t.fm.status] ?? 0) + 1
    const deps = [].concat(t.fm.depends_on ?? [])
    console.log(`${t.fm.id}  ${String(t.fm.status).padEnd(11)}  ${t.fm.title}${deps.length ? `  <- ${deps.join(',')}` : ''}`)
  }
  console.log(STATUSES.map((s) => `${s}:${counts[s]}`).join('  '))
}

if (cmd === 'ready') {
  const ready = tickets.filter(
    (t) => t.fm.status === 'todo' && [].concat(t.fm.depends_on ?? []).every((d) => byId.get(d)?.fm.status === 'done'),
  )
  for (const t of ready) console.log(`${t.fm.id}  ${t.fm.title}`)
  if (!ready.length) console.log('(none ready)')
}

if (cmd === 'done') {
  const open = tickets.filter((t) => t.fm.status !== 'done')
  if (open.length || !tickets.length) {
    console.log(`not done — open: ${open.map((t) => `${t.fm.id}(${t.fm.status})`).join(', ') || 'no tickets'}`)
    process.exit(1)
  }
  console.log(`all ${tickets.length} tickets done`)
}
