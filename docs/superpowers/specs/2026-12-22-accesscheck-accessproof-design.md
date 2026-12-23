# AccessCheck — Lean Design Document (Updated)

**Date:** 2026-12-23  
**Challenge:** Open Agentic Web Challenge (deadline 2027-01-11 16:00 UTC)  
**Directory:** `D:\accesscheck`  
**Reference Repo:** `D:\agentic-web` (`cognizant-ai-labs/agentic-web`, commit `6d14439`, MVP Profile 0.3)

## Key Safety & Architecture Decisions
1. **Code decides, never the AI:** A single zero-dependency ESM file (`accessproof.js`) deterministically evaluates evidence records against visitor requirements.
2. **Direct verbatim hotel reads (no LLM copying):** When a hotel's peer agent network runs in the visitor's browser after consent, AccessCheck captures the hotel's raw structured bundle **directly** from the runtime's `engine.actions.execute` return path (and also propagates `sly_data` per spec) without modifying `runtime/`. The LLM cannot alter measurements, dates, sources, or URLs.
3. **Worst-wins 5-state safety rule:** `fail > conflict > stale > unknown > pass`. Missing, stale, or conflicting evidence **never** produces `pass` or `recommended`.
4. **Lean structure (no separate package):**
   - `sites/accesscheck/js/accessproof.js` — single reusable checker file (copied/tested directly with `node:test` in `tests/accessproof.test.mjs`).
   - `sites/accesscheck/` — Origin 1 (`http://127.0.0.1:8080` local): accessible visitor UI, requirements editor, direct peer capture, deterministic verifier, and confirmation-gated follow-up inquiry action.
   - `sites/hotel-a/` — Origin 2 (`http://localhost:8081` local): **Harborcrest Inn** (**Sample Demo Data**) — claims accessible, measured `74 cm` bathroom door (`FAIL` + `CONFLICT` vs. blanket claim) -> `NOT RECOMMENDED`.
   - `sites/hotel-b/` — Origin 3 (`http://[::1]:8082` local): **Cedarline Suites** (**Sample Demo Data**) — measured `84 cm` bathroom door, step-free entrance, and verified lift access -> `RECOMMENDED` (`PASS`), so judges see both a clear failure/conflict and a clear verified pass.
5. **Sample Demo Data labeling:** Every venue card, evidence diagram, and peer response is clearly labeled **Sample Demo Data**. `docs/adding-real-venues.md` documents how to swap in 1–2 real venues after checking with a wheelchair user.

## Build Order
1. `accessproof.js` + `tests/accessproof.test.mjs` (covers pass, fail, missing/unknown lift, stale, conflict, unit conversion, malformed input, and claim contradictions).
2. `sites/hotel-a/` + `sites/accesscheck/` end to end, proving direct verbatim hotel data capture and passing `build_network.mjs --check`, `check_partner.mjs`, and `conformance/check_site.mjs`.
3. Add `sites/hotel-b/` (passing hotel) and verify all 3 origins together.
