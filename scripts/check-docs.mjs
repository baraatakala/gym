/**
 * Checks that the documentation and the code still agree (npm run docs:check, part of npm run check):
 *
 *  1. Every relative link in the Markdown files points to a file that exists, and every #anchor to a heading.
 *  2. Every docs/*.md file named in code, SQL or tests exists.
 *  3. Every migration has a down script, every down script a migration, and every migration a row in
 *     docs/MIGRATIONS.md.
 *  4. Every finding ID (AUD-xx, UI-xx, ENG-xx) used anywhere has a row in docs/AUDIT_LEDGER.md, and no row
 *     is duplicated.
 *  5. Every `npm run <script>` named in the docs exists in package.json.
 *
 * It cannot tell whether the prose is still true; see docs/WORKFLOW.md.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const rel = (abs) => relative(ROOT, abs).replaceAll('\\', '/');

function walk(dir, keep) {
  const out = [];
  if (!existsSync(join(ROOT, dir))) return out;
  for (const name of readdirSync(join(ROOT, dir))) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = `${dir}/${name}`;
    if (statSync(join(ROOT, path)).isDirectory()) out.push(...walk(path, keep));
    else if (keep(path)) out.push(path);
  }
  return out;
}

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens. */
const slug = (heading) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[`*_]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-');

/** Markdown without fenced code blocks, so example links in code are ignored. */
const prose = (text) => text.replace(/^```[\s\S]*?^```/gm, '');

const markdown = [...readdirSync(ROOT).filter((f) => f.endsWith('.md')), ...walk('docs', (p) => p.endsWith('.md'))];
const anchors = new Map(markdown.map((file) => [file, new Set([...prose(read(file)).matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => slug(m[1])))]));

// 1. Links between documents
for (const file of markdown) {
  for (const [, target] of prose(read(file)).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:)/.test(target)) continue;
    const [path, anchor] = target.split('#');
    const resolved = path ? rel(resolve(ROOT, dirname(file), path)) : file;
    if (!existsSync(join(ROOT, resolved))) {
      problems.push(`${file}: link to missing file ${target}`);
      continue;
    }
    if (anchor && resolved.endsWith('.md') && !anchors.get(resolved)?.has(anchor)) {
      problems.push(`${file}: link to missing heading ${target}`);
    }
  }
}

// 2. Documents named in code
const code = walk('src', () => true)
  .concat(
    walk('supabase', () => true),
    walk('tests', (p) => !p.includes('/.output/')),
    walk('scripts', () => true),
  )
  .filter((p) => /\.(ts|tsx|mjs|js|sql|json|toml|css)$/.test(p));
for (const file of code) {
  for (const [doc] of read(file).matchAll(/docs\/[A-Za-z_]+\.md/g)) {
    if (!existsSync(join(ROOT, doc))) problems.push(`${file}: refers to missing ${doc}`);
  }
}

// 3. Migrations, down scripts and the ledger
const migrations = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql'));
const rollbacks = readdirSync(join(ROOT, 'supabase/rollbacks')).filter((f) => f.endsWith('.down.sql'));
const ledger = read('docs/MIGRATIONS.md');
for (const m of migrations) {
  const base = m.replace(/\.sql$/, '');
  const version = base.split('_')[0];
  if (!rollbacks.includes(`${base}.down.sql`)) problems.push(`supabase/migrations/${m}: no down script in supabase/rollbacks`);
  if (!ledger.includes(`\`${version}\``)) problems.push(`supabase/migrations/${m}: no row in the docs/MIGRATIONS.md ledger`);
}
for (const r of rollbacks) {
  if (!migrations.includes(r.replace(/\.down\.sql$/, '.sql'))) problems.push(`supabase/rollbacks/${r}: no matching migration`);
}

// 4. Finding IDs
const audit = read('docs/AUDIT_LEDGER.md');
const rows = [...audit.matchAll(/^\| ((?:AUD|UI|ENG)-\d+) \|/gm)].map((m) => m[1]);
for (const id of new Set(rows.filter((id, i) => rows.indexOf(id) !== i))) problems.push(`docs/AUDIT_LEDGER.md: ${id} has more than one row`);
const used = new Map();
for (const file of [...code, ...markdown.filter((f) => f !== 'docs/AUDIT_LEDGER.md')]) {
  for (const [id] of read(file).matchAll(/\b(?:AUD|UI|ENG)-\d{2}\b/g)) if (!used.has(id)) used.set(id, file);
}
for (const [id, file] of used) if (!rows.includes(id)) problems.push(`${file}: ${id} is not in docs/AUDIT_LEDGER.md`);

// 5. npm scripts named in the docs
const scripts = Object.keys(JSON.parse(read('package.json')).scripts);
for (const file of markdown) {
  for (const [, name] of read(file).matchAll(/npm run ([a-z][\w:-]*)/g)) {
    if (!scripts.includes(name)) problems.push(`${file}: "npm run ${name}" is not a script in package.json`);
  }
}

if (problems.length) {
  console.error(`Documentation check found ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log(`Documentation check passed: ${markdown.length} documents, ${migrations.length} migrations, ${rows.length} findings.`);
}
