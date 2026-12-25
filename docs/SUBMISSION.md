# Open Agentic Web Challenge — Submission Kit

> **Before submitting (deadline: January 11, 2027 at 16:00 UTC):**
> 1. Replace the `Sample Demo Data` venues with 1–2 real venues checked alongside a wheelchair user if possible (keep the `Sample Demo Data` badge on any fictional venue).
> 2. Deploy all 3 folders (`sites/accesscheck`, `sites/hotel-a`, `sites/hotel-b`) to **3 separate HTTPS origins** (Cloudflare Pages, Netlify, or Vercel).
> 3. Run `node scripts/set-origins.mjs --hotel-a https://<hotel-a> --hotel-b https://<hotel-b>` to wire URLs and rebuild networks.
> 4. Run `node D:\agentic-web\conformance\check_site.mjs https://<accesscheck>/` (add `CONFORMANCE_OTARI_API_KEY` to test the live model call `P2`).
> 5. Upload your **< 2 min** YouTube demo video (public, your own voice, no copyrighted music/trademarks).

---

## How to Test (Try-It-Out Instructions for Devpost)

1. **Instant no-API-key preview (start here):** Open **https://accesscheck-app.vercel.app** and click **`View sample result (no API key needed)`**.
   - At the default **80 cm** requirement: **Harborcrest Inn** shows **`NOT RECOMMENDED`** (`FAIL` + `CLAIM CONFLICT`, because it claims full accessibility while measuring `74 cm`), while **Cedarline Suites** shows **`RECOMMENDED (VERIFIED PASS)`** (`84 cm` measured, step-free entrance, operational lift).
   - Change **Min bathroom door width (cm)** to **`85`** and click **Update & re-verify**: Cedarline flips to **`NOT RECOMMENDED`** (`FAIL` only — **no** `CLAIM CONFLICT`, because Cedarline honestly stated `84 cm` and the evidence confirms `84 cm`).
   - Open the `74 cm` / `84 cm` SVG evidence diagrams and click **`Review & approve follow-up`** to test the confirmation dialog and receipt.
2. **Live cross-origin peer agent execution (with your own LLM key):** Scroll to **Ask AccessCheck Assistant**, expand **AI model settings**, connect Otari or OpenRouter (or paste any OpenAI-compatible key), and click **Compare both hotels**. Approve the browser consent card for each separate HTTPS hotel origin (`accesscheck-hotel-a.vercel.app` and `accesscheck-hotel-b.vercel.app`). Each hotel's agent executes inside your browser while your API key stays strictly with your chosen LLM router.

---

## Project Description (Draft for Devpost)

**Title:** AccessCheck — Verifiable Hotel Accessibility Across the Open Agentic Web

**One-liner:** Browser-side open agentic web app that loads peer hotel agents with consent, verifies measurements directly with deterministic `accessproof.js` code (so AI can't alter numbers or fake a pass), and never recommends a venue with missing, stale, or conflicting evidence.

### What problem it solves
Travelers who rely on wheelchair access often arrive to find that a hotel's "wheelchair accessible" listing doesn't match reality — a bathroom door is 74 cm instead of 80 cm, or lift access isn't documented at all. Plain AI chatbots make this worse by trusting vague marketing copy or silently rounding/guessing measurements.

### How it works
- **Three separate open agentic websites (CORS enabled):**
  - **AccessCheck** (Origin 1): visitor-facing accessible web app (WCAG 2.2 AA).
  - **Harborcrest Inn / Hotel A** (Origin 2, Sample Demo Data): claims `"Fully wheelchair accessible guest rooms"`, publishes a dated `74 cm` bathroom door audit.
  - **Cedarline Suites / Hotel B** (Origin 3, Sample Demo Data): publishes dated, sourced proof for `84 cm` bathroom door, step-free entrance, and operational lift access.
- **Real cross-origin peer execution with consent:** When the visitor clicks **Compare both hotels**, the browser runtime shows a consent card for each hotel origin *before* fetching its manifest, network JSON, or hidden action bridge. Each hotel's agent executes inside the visitor's browser using the visitor's own LLM key — the key never leaves the chosen LLM router.
- **Zero-LLM-tampering direct bridge capture:** `site.js` captures the unmodified JSON bundle straight from each hotel bridge's `engine.actions.execute` return path (and verifies exact origin + `venueId` + `evidenceUrl` origin to prevent cross-origin spoofing) and also propagates per-hotel `sly_data` per spec.
- **Deterministic single-file checker (`accessproof.js`):** Zero-dependency ESM module (usable in browsers and Node.js) enforcing worst-wins 5-state logic (`fail > conflict > stale > unknown > pass`). Missing, stale, unverified, malformed, or conflicting evidence can **never** produce a green `RECOMMENDED` verdict.
- **Confirmation-gated follow-up questions:** For any failing, conflicting, stale, or missing requirement, AccessCheck drafts a grounded follow-up question and requires explicit approval in an accessible browser `<dialog>` (`effect: "irreversible"`) before recording the receipt.

### Open-source reusable asset
- `sites/accesscheck/js/accessproof.js` — drop-in, zero-dependency deterministic accessibility evidence verifier (~350 lines) with 24 automated `node:test` tests covering pass, fail, missing/unknown, stale, fresh-supersedes-stale, conflicting audits, honest numeric disclosures, unit conversions (`mm`/`cm`/`in`), cross-origin spoofing, malformed payloads, and concurrency guards.

### Built with
Open Agentic Web MVP Profile 0.3 (`cognizant-ai-labs/agentic-web` `nsDeploy` browser runtime, commit `6d14439`), vanilla HTML/CSS/ESM JavaScript, JSON Schema-aligned validation, SVG measurement diagrams, and Node.js 22+ `node:test`.

### Demo data transparency
Demo hotels in this repository are explicitly labeled **Sample Demo Data** on every page, card, JSON payload, and evidence SVG. We plan to replace or supplement them with 1–2 real venues measured alongside a wheelchair user.

---

## Video Script (< 2 Minutes — Target: 1:45)

- **0:00–0:15 — The Problem** *(Show AccessCheck landing page)*
  > "Wheelchair users can't trust vague 'accessible' hotel labels — and regular AI chatbots guess or round numbers. This is AccessCheck, built on the Open Agentic Web spec."
- **0:15–0:35 — Architecture & Safety Rule** *(Briefly pan over the 3 trust cards & requirements form)*
  > "AccessCheck runs entirely in the browser with three guarantees: a single deterministic checker file decides pass or fail — never the AI; hotel data is captured straight from each hotel's cross-origin bridge so the model can't alter a measurement; and your API key never leaves your chosen LLM router."
- **0:35–1:05 — Consent + Live Peer Execution** *(Click **Compare both hotels**, pause on consent card, click **Allow** for Hotel A and Hotel B)*
  > "Both hotels are published on separate HTTPS origins with CORS enabled. Before contacting either one, the runtime asks my consent. Once I allow them, each hotel's agent runs right inside my browser."
- **1:05–1:25 — Result: Fail/Conflict vs. Verified Pass** *(Show Harborcrest Inn `NOT RECOMMENDED` + `FAIL` + `CONFLICT` + open 74 cm SVG diagram; show Cedarline Suites `RECOMMENDED` + `PASS` + 84 cm SVG)*
  > "Harborcrest Inn claims to be fully accessible, but its audit measures a 74 cm bathroom door — failing my 80 cm requirement and triggering a claim conflict. Cedarline Suites passes all three checks with fresh, sourced evidence. Change my requirement to 70 cm, and the deterministic code re-verifies instantly."
- **1:25–1:45 — Approved Follow-Up & Close** *(Click **Review & approve follow-up**, show accessible confirmation dialog, approve, show receipt with Copy / Mail link)*
  > "For Harborcrest Inn, AccessCheck drafts a concrete follow-up question and requires my browser confirmation before recording it. Everything — including the reusable `accessproof.js` checker and 24 tests — is open source."

---

## Screenshot Checklist
1. AccessCheck landing page (header, trust strip, requirements, unverified cards).
2. Live consent card asking permission to contact a separate hotel origin.
3. Side-by-side results: Harborcrest Inn (`NOT RECOMMENDED` / `FAIL` + `CONFLICT`) and Cedarline Suites (`RECOMMENDED` / `PASS`).
4. Harborcrest Inn `74 cm` evidence SVG diagram + Cedarline Suites `84 cm` diagram.
5. Accessible confirmation dialog for approving the follow-up question + recorded receipt.
6. `conformance/check_site.mjs` terminal output showing `Result: PASS`.
