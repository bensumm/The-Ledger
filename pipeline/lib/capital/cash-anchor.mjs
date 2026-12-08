/* cash-anchor.mjs — persist Ben's cash ANCHOR ({ cashGp, statedAt }) for the total-capital read.
   NOTE (PLAN-CASH-TRACKING): the GE cash stack is not in any log, but idle cash is no longer merely
   "stated" — the stored figure is the ANCHOR that lib/derive-cash-tiers.mjs runs FORWARD from (anchor +
   Σ sells-after-tax − Σ buys − resting-bid escrow). So this module stores the starting point;
   derive-cash-tiers.mjs computes the current balance. A re-anchor (pipeline/commands/derive-cash.mjs <amount>) is the manual
   reset — the first anchor, or the one DOWN correction when Ben is short / spent gp off-ledger (the
   only movement the log can't see). Stored in gitignored `.capital-state.json` at the repo root;
   read by cashderive, whose loadDerivedCash feeds watch-positions.mjs's SUMMARY footer (availableCash) and
   screen-flip-niches.mjs's --capital default (**deployablePool**, `screen-flip-niches.mjs:234`; this header
   said liquidCapital until 2026-08-09; every other doc had it right) — consumers no longer read this anchor directly.
   Impure (fs) — kept OUT of the pure capital-utilization.mjs
   / cashderive deriveCash so those stay fixture-testable. */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_DIR } from '../paths.mjs';   // chunk 6: was '../commands/sync-fills.mjs' (a lib importing a command inverted the layering)

const FILE = repoDir => path.join(repoDir, '.capital-state.json');

/* readCash() -> the stored record | { corrupt: true } (present, unreadable) | null (absent → unknown). */
export function readCash(repoDir = REPO_DIR) {
  let text;
  try { text = fs.readFileSync(FILE(repoDir), 'utf8'); } catch { return null; }
  try {
    const j = JSON.parse(text);
    if (j && (typeof j.cashGp === 'number' || (j.source === 'runelite' && typeof j.coinsGp === 'number'))) return { ...j, statedAt: j.statedAt || null };
  } catch { /* fall through */ }
  return { corrupt: true };
}

function writeAtomic(repoDir, rec) {
  const tmp = FILE(repoDir) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n');
  fs.renameSync(tmp, FILE(repoDir));
  return rec;
}

/* writeCash(gp) -> the persisted record; stamps statedAt so the footer can age/staleness-banner it. */
export function writeCash(cashGp, repoDir = REPO_DIR) {
  return writeAtomic(repoDir, { cashGp, statedAt: new Date().toISOString() });
}

export function writeLiveAnchor({ coinsGp, statedAt, bankMs }, repoDir = REPO_DIR) {
  return writeAtomic(repoDir, { source: 'runelite', coinsGp, statedAt, bankMs });
}

/* clearCash() -> true if a stored balance was removed (forget the stated figure). */
export function clearCash(repoDir = REPO_DIR) {
  try { fs.unlinkSync(FILE(repoDir)); return true; } catch { return false; }
}
