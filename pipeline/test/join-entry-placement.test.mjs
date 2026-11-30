#!/usr/bin/env node
// Runs join-entry-placement.mjs --selftest in CI: a synthetic market in a temp dir, never the real archive.
import { selftest } from '../commands/join-entry-placement.mjs';
selftest();
