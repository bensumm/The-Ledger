#!/usr/bin/env node
/* lint-budget.test.mjs — pins raiseCeiling: a raise needs a reason, must exceed the ceiling, and is recorded.
 * Run: node pipeline/test/lint-budget.test.mjs. */
import assert from 'node:assert/strict';
import { raiseCeiling, checkDocs } from '../ci/lint-budget.mjs';

const fresh = () => ({ plans: 5, docs: { 'docs/X.md': 100 } });
assert.throws(() => raiseCeiling(fresh(), 'docs/X.md', 120, '', 'd'), /--reason/);
assert.throws(() => raiseCeiling(fresh(), 'docs/X.md', 90, 'ok', 'd'), /within its ceiling/);
assert.throws(() => raiseCeiling(fresh(), 'docs/Y.md', 120, 'ok', 'd'), /no ceiling/);
const b = raiseCeiling(fresh(), 'docs/X.md', 120, ' owner ok ', '2026-12-02');
assert.equal(b.docs['docs/X.md'], 120);
assert.deepEqual(b.allowances, [{ file: 'docs/X.md', from: 100, to: 120, reason: 'owner ok', date: '2026-12-02' }]);
assert.deepEqual(checkDocs(b, () => 120, 0), []);
assert.match(checkDocs(fresh(), () => 120, 0)[0], /ask the owner for an allowance/);
console.log('lint-budget: 7 checks passed');
