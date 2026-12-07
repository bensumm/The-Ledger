# PLAN — executor rules, standing exclusions, used chunk ids

Landed shas per chunk: `SHIPPED.md`. Open work: `docs/BACKLOG.md` (no plan) and `plans/` (active plans). Process: `docs/PLANNING.md`. Old scoreboard:
`git show a3e08de:PLAN.md`; its fates: `git show a27dc01:pipeline/experiments/LN1-FATES.md`.

## Executor rules (apply to every chunk)

- End each chunk with: `node --check` on touched JS; `node pipeline/ci/run-tests.mjs`; the CI guards
  (`.github/workflows/checks.yml`); a real browser or Playwright pass for any app change (`serve.cmd`);
  `APP_VERSION` / skill `version:` bumps per CLAUDE.md rule 5; a descriptive commit; landing per `/ship`. If the
  deployed app changed, watch `pages-build-deployment` to success.
- No PII in any tracked file or commit message.
- NEVER edit RuneLite's own `exchange.log`; the writable source is the sibling `coffer-manual.log`.
- `positions.json` / `fills.json` are pipeline outputs: only `sync-fills.mjs` writes them.
- `git add` only the files you changed; rebase if `main` moved.
- Unrelated debt goes to `docs/BACKLOG.md` as one line; don't fix drive-by.
- Spec style: the rule plus one cheap named anchor. No pasted live data; it rots.
- Every chunk carries its own reconciling docs pass (CLAUDE.md rule 8): fix superseded statements in place; move,
  never copy.

## Dispatch

- The coordinator hands one chunk per subagent. Chunks run in parallel only when their primary files are disjoint
  (different functions of one file is acceptable, the same function is not). Parallel lanes use worktrees; the
  coordinator rebases and lands each one, never force-pushing `main`.
- At the start of each wave after the first, a separate agent sweeps the docs for drift the previous wave left.

## Out of scope (standing decisions — don't re-open without Ben)

- App-native offer polling loop — the agent-run `watch-positions.mjs` + `/loop` routine stays.
- RuneLite-Android / mobile auto-capture — wrong client.
- Cloud backend / PC-as-server — GitHub-as-backend chosen.
- `momVerdict` changes (T1, BT9): strength display-only; BT6 measured hold vs cut ≈ 0.
- Rating cutoff/weight calibration — placeholder values stay until the validation study.
- Converting skills to subagents — scripts do the heavy lifting; skills encode judgment.

## Chunk ids already used (read by `lint-plan-refs.mjs --collisions`; never reuse)

Used ids: A1 A2 A3 A4 A5 A6 A7 A8 AB4 AB5 AB6 AB7 AB8 AB9 AC-0 AC1 AC2 AC3 AC4 AC4a AC4b AC5 AC6 AC7 AC8 AC9 AF1/AF2 AF1b AF3 AF3b AF4 AF5 AF6 AF7 AF8 AF9 AL1 AL2 AL3 AL4 AL5 AO1 AP1 AP2 AP3 AP4 AP5 ARCH-1 ARCH-2 ARCH-3 AZ1 AZ2 AZ3 B1 B2 B3 B4 B5 BD1 BD2 BD3 BD4 BD5 BD6 BE1 CI1 CNV1 CNV2 CNV3 CNV4 COD-1 COD-2 COD-3 COD-4 CT1 D0 D1 D2 D3 D4 D5 DL1 DL2 DL3 DL4 DOC-1 DOC-2 DOC-3 DOC-4 DOC-5 DP1 DS0 DS1 DS2 DS3 DS4 DS5 DS6 DS7 DS8 DS9 DT1 DT1b DT2 DT3 DT4 DT4b DT4c DT5 DT6 E1 E2 E3 E4 EC5 EF-0a EF0 EF1 EF2 EF3 F1 F2 F3 F4 F5 F6 F7 F8 FA1 FA2 FA3 FA4 FA5 FA6 FA7 FC1 FD1 FD2 FD3 FD4 FD5 FD6 FD7 FX1 G1 G2 G3 G4 G5 G6 G7 GA1 GC1 GN-0 GN-1 GN-2 H1 H2 H3 H4 HYB1 HYB2 HYB3 K1 K2 K3 L1 LH1 LH2 LH3 LU1 LW1 LW2 LW3 M1 M2 M3 M4 M5 M6 MCP0 MCP1 MCP2 N1 NY1 NY2 O1 O2 O3 O4 O5 O6 OR1 OR2 P1 P8 PC1 PC2 PC3 PC4 PF1 PF1b PF2 PF3 PF4 PF5 PF6 PF7 PF8 PM1 PM2 Q1 Q2 Q3 Q4 Q5 R1 R2 R3 R3b R4 R4b R5 R6 R7 R8 RB-0 RB-1 RB-2 RB-3 RB-4 RB-5 RC-S1 RC-S2 RC-S3 RC1 RC2 RC3 RL1 RL2 RL3 Rule-8 S1 S2 S3 SC0 SC1 SC2 SC3 SC4 SC5 SC6 SCP0 SCP1 SCP2 SCP3 SCP4 SEP10 SEP11a SEP11b SEP12 SEP13 SEP14 SEP15 SEP16 SEP16a SEP16b SEP16c SEP16d SEP16e SEP1a SEP1b SEP2 SEP3 SEP4 SEP5 SEP6 SEP7 SEP8 SEP9 SF-1 SF-2 SF-3 SL1 SM0 SM1 SM2 SM3 SM4 SM5 SP1 SP2 SP3 SP4 SP5 SP5-code SR1 SVX1 SVX2 SVX3 SVX4 SVX5 SVX6 SVX7 SVX8 SVX9 SVX10 SVX11 SY1 SZF1 SZF2 SZF3 SZF3b SZF4 SZF5 SZF6 SZF6a SZF6b SZF6b2 SZF6c T1 T2 TB1 TC1 TD1 TD2 TD3 TG1 TP1 TP2 TP3 TR1 TR2 TR3 TR4 TR5 TV1 V1 V2 V2-P0 V2-P1 V2-P2 V2-P3 V2-P4a V2-P4b V2-P4c V2-P5 V2-P6a V2-P6b V2-P6c V2-P7 V2-P8 V3 V4 V5 V6 W1 W3-1 W3-2 W3-3 WC1 WC2 WC3 WC4 WV1 WV2 WV3 WV4 WV5 WX1 X1 X2 YA1 YF1 YP1 YP2 YS1 YS2 YT1 YV1
