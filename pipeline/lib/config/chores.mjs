/* chores.mjs — recurring upkeep the tool tracks itself, so no agent has to remember it from prose.
 * The backup, archive prune and hole-fill are cheap and zero-git, so they RUN (detached) when due. The outcomes
 * rebuild is slow and networked, so it is only ANNOUNCED. Announcements go to stderr: callers stub console.log. */
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVE_RETAIN_DAYS } from '../market/archive.mjs';

const PIPELINE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = join(PIPELINE, '.cache');
export const BACKUP_STAMP = join(CACHE, 'last-backup');
const ATTEMPT_STAMP = join(CACHE, 'last-backup-attempt');
const ANNOUNCE_STAMP = join(CACHE, 'last-chore-notice');
const PRUNE_STAMP = join(CACHE, 'last-archive-prune');
const HOLEFILL_STAMP = join(CACHE, 'last-archive-holefill');
const PRICECARD_STAMP = join(CACHE, 'last-price-card');
const STRATEGY_STAMP = join(CACHE, 'last-strategy-log');
const OUTCOMES = join(PIPELINE, '..', 'outcomes.json');

const HOUR = 3600e3;
const BACKUP_EVERY = 20 * HOUR;
const BACKUP_RETRY = 1 * HOUR;
const BACKUP_OVERDUE = 72 * HOUR;
const OUTCOMES_STALE = 7 * 24 * HOUR;
const ANNOUNCE_EVERY = 6 * HOUR;
const PRUNE_EVERY = 24 * HOUR;
const HOLEFILL_EVERY = 6 * HOUR;
const PRICECARD_EVERY = 24 * HOUR;
const STRATEGY_EVERY = 24 * HOUR;
export const HOLEFILL_ARGS = ['--grain', '5m,1h', '--days', '2,7', '--limit', '400'];

/* PURE. Ages in ms, null = never. → { runBackup, notices[] } */
export function dueChores({ backupAge, attemptAge, outcomesAge, noticeAge, pruneAge = 0, holeFillAge = 0, priceCardAge = 0, strategyLogAge = 0 }) {
  const over = (age, lim) => age == null || age > lim;
  const notices = [];
  if (over(noticeAge, ANNOUNCE_EVERY)) {
    const days = ms => Math.floor(ms / (24 * HOUR));
    if (backupAge == null ? attemptAge > BACKUP_RETRY : backupAge > BACKUP_OVERDUE) notices.push(`private backup ${backupAge == null ? 'has never succeeded' : `last succeeded ${days(backupAge)}d ago`} — run: node pipeline/commands/backup-data.mjs`);
    if (over(outcomesAge, OUTCOMES_STALE)) notices.push(`outcomes.json is ${outcomesAge == null ? 'missing' : days(outcomesAge) + 'd old'} — run when idle: node pipeline/commands/join-outcomes.mjs`);
  }
  return { runBackup: over(backupAge, BACKUP_EVERY) && over(attemptAge, BACKUP_RETRY), runPrune: over(pruneAge, PRUNE_EVERY), runHoleFill: over(holeFillAge, HOLEFILL_EVERY), runPriceCard: over(priceCardAge, PRICECARD_EVERY), runStrategyLog: over(strategyLogAge, STRATEGY_EVERY), notices };
}

const detach = args => { const p = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true }); p.on('error', () => {}); p.unref(); };
const mtimeAge = (f, now) => { try { return now - fs.statSync(f).mtimeMs; } catch { return null; } };
const sameLocalDay = (f, now) => { try { return new Date(fs.statSync(f).mtimeMs).toDateString() === new Date(now).toDateString(); } catch { return false; } };
const stamp = f => { fs.mkdirSync(dirname(f), { recursive: true }); fs.writeFileSync(f, String(Date.now())); };

// A linked worktree (its .git is a file) holds committed stubs, not the live data.
export const isLinkedWorktree = root => { try { return fs.statSync(join(root, '.git')).isFile(); } catch { return false; } };

/* Never throws and never blocks the read. Skipped under CI and test runs. */
export function runChores({ now = Date.now(), env = process.env } = {}) {
  if (env.CI || env.COFFER_NO_CHORES || isLinkedWorktree(join(PIPELINE, '..'))) return;
  try {
    const r = dueChores({ backupAge: mtimeAge(BACKUP_STAMP, now), attemptAge: mtimeAge(ATTEMPT_STAMP, now), outcomesAge: mtimeAge(OUTCOMES, now), noticeAge: mtimeAge(ANNOUNCE_STAMP, now), pruneAge: mtimeAge(PRUNE_STAMP, now), holeFillAge: mtimeAge(HOLEFILL_STAMP, now), priceCardAge: sameLocalDay(PRICECARD_STAMP, now) ? mtimeAge(PRICECARD_STAMP, now) : null, strategyLogAge: sameLocalDay(STRATEGY_STAMP, now) ? mtimeAge(STRATEGY_STAMP, now) : null });
    if (r.runPrune) {
      stamp(PRUNE_STAMP);
      const before = new Date(now - ARCHIVE_RETAIN_DAYS * 24 * HOUR).toISOString();
      detach([join(PIPELINE, 'lib', 'market', 'archive.mjs'), '--prune-before', before]);
    }
    if (r.runHoleFill) {
      stamp(HOLEFILL_STAMP);
      detach([join(PIPELINE, 'commands', 'backfill-archive.mjs'), ...HOLEFILL_ARGS]);
    }
    if (r.runPriceCard) {
      stamp(PRICECARD_STAMP);
      detach([join(PIPELINE, 'commands', 'build-price-card.mjs')]);
    }
    if (r.runStrategyLog) {
      stamp(STRATEGY_STAMP);
      detach([join(PIPELINE, 'commands', 'log-strategy-picks.mjs')]);
    }
    if (r.runBackup) {
      stamp(ATTEMPT_STAMP);
      detach([join(PIPELINE, 'commands', 'backup-data.mjs')]);
    }
    if (r.notices.length) { stamp(ANNOUNCE_STAMP); for (const n of r.notices) console.error('chore · ⚠ ' + n); }
  } catch { /* upkeep must never cost a market read */ }
}
