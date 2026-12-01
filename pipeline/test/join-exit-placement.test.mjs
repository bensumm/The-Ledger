#!/usr/bin/env node
// Runs join-exit-placement.mjs --selftest in CI: synthetic, in memory, never the real archive.
import { selftest } from '../commands/join-exit-placement.mjs';
selftest();
