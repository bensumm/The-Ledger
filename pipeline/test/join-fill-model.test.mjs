#!/usr/bin/env node
// Runs join-fill-model.mjs --selftest in CI: synthetic, in memory, never the real archive.
import { selftest } from '../commands/join-fill-model.mjs';
selftest();
