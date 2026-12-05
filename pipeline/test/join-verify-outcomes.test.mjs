#!/usr/bin/env node
// Runs join-verify-outcomes.mjs --selftest in CI: synthetic, in memory, never the real archive or ledger.
import { selftest } from '../commands/join-verify-outcomes.mjs';
selftest();
