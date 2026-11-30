#!/usr/bin/env node
// Runs join-reverse-placement.mjs --selftest in CI: a synthetic market in memory, never the real archive.
import { selftest } from '../commands/join-reverse-placement.mjs';
selftest();
