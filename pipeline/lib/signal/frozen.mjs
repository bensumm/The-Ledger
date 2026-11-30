/* frozen.mjs — the FROZEN-AT guard a pre-registered study uses: the script, and the modules its numbers come
 * from, must match the commit its header names, or the output says which differ. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const frozenAt = text => (/^ \* FROZEN-AT: ([0-9a-f]{7,40})\b/m.exec(text) || [])[1] ?? null;
const norm = t => t.replace(/\r\n/g, '\n').replace(/^ \* FROZEN-AT: .*$/m, '');

/* → { sha, state: placeholder | matches | DIFFERS | unknown-sha | unverified, deps: [dependency paths that differ] | null }.
 * rel and deps are repo-relative; show/diff are injectable for tests. */
export function frozenCheck({ text, rel, deps = [], root, show, diff }) {
  const sha = frozenAt(text);
  if (!sha) return { sha: null, state: 'placeholder', deps: null };
  const git = a => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const showFn = show ?? (s => git(['show', `${s}:${rel}`]));
  const diffFn = diff ?? (s => (deps.length ? git(['diff', '--name-only', s, '--', ...deps]).split('\n').filter(Boolean) : []));
  let state;
  try { state = norm(showFn(sha)) === norm(text) ? 'matches' : 'DIFFERS'; } catch {
    try { git(['--version']); } catch { return { sha, state: 'unverified', deps: null }; }
    try { git(['cat-file', '-e', `${sha}^{commit}`]); state = 'DIFFERS'; } catch { return { sha, state: 'unknown-sha', deps: null }; }
  }
  try { return { sha, state, deps: diffFn(sha) }; } catch { return { sha, state, deps: null }; }
}

/* A run on the real archive (no --db, or --db naming it) needs a matching freeze with unchanged dependencies;
 * --post-hoc overrides that (the output says so), never the placeholder. */
/* null when the path does not resolve to a real file: an alias the OS would still open (a trailing dot or space,
 * file:) refuses rather than slipping past the comparison. */
const ident = p => { try { const r = fs.realpathSync.native(path.resolve(p)); return process.platform === 'win32' ? r.toLowerCase() : r; } catch { return null; } };
export function refuseRun(args, frozen, defaultDb) {
  if (args.db) { const id = ident(args.db); if (id === null) return true; if (id !== ident(defaultDb)) return false; }
  if (frozen.state === 'placeholder') return true;
  return !args['post-hoc'] && !(frozen.state === 'matches' && Array.isArray(frozen.deps) && frozen.deps.length === 0);
}
