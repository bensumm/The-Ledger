#!/usr/bin/env node
// Runs join-cut-outcomes.mjs --selftest in CI: synthetic, in memory, never the real archive.
import { selftest } from '../commands/join-cut-outcomes.mjs';
selftest();
