# AccessCheck & AccessProof

**Open Agentic Web Challenge** prototype built on **MVP Profile 0.3** (`cognizant-ai-labs/agentic-web`, commit `6d14439`).

## Live Deployment (3 Separate HTTPS Origins, CORS Enabled)
- **AccessCheck (Origin 1):** https://accesscheck-app.vercel.app
- **Harborcrest Inn / Hotel A (Origin 2 — Sample Demo Data):** https://accesscheck-hotel-a.vercel.app
- **Cedarline Suites / Hotel B (Origin 3 — Sample Demo Data):** https://accesscheck-hotel-b.vercel.app

Verified with `node D:\agentic-web\conformance\check_site.mjs https://accesscheck-app.vercel.app/ --scripted-only` → **`Result: PASS`**.

AccessCheck verifies hotel accessibility claims against dated, sourced physical measurement evidence — running published peer hotel agent networks **inside the visitor's browser with consent**, across **3 separate origins with CORS enabled**, and using a **single zero-dependency deterministic checker file** (`accessproof.js`) so the AI never decides pass/fail or alters a measurement.

> **Sample Demo Data Notice:** Both demo hotels (**Harborcrest Inn** and **Cedarline Suites**) and their measurement diagrams are clearly labeled **Sample Demo Data** created to test verification behavior. See [docs/adding-real-venues.md](docs/adding-real-venues.md) for replacing them with 1–2 real venues checked with a wheelchair user.

## Core Safety Rule
- **Code decides, never the AI:** `sites/accesscheck/js/accessproof.js` runs deterministic worst-wins verification (`fail > conflict > stale > unknown > pass`).
- **No false green results:** Missing, stale, unverified, malformed, or conflicting evidence **never** produces `pass` or `recommended`.
- **Direct verbatim peer capture (no LLM copying):** When a visitor approves a hotel consent card, `site.js` captures the unmodified JSON bundle straight from the hotel bridge's `engine.actions.execute` return path (and propagates per-hotel `sly_data` per spec) before the LLM summarizes it.

## Layout
```text
sites/
  accesscheck/             # Origin 1 (http://127.0.0.1:8080) — visitor UI + verifier + follow-up confirmation
    js/accessproof.js      # Reusable single-file zero-dependency checker (browser + Node ESM)
  hotel-a/                 # Origin 2 (http://localhost:8081) — Harborcrest Inn (Sample: 74 cm door -> FAIL + CONFLICT)
  hotel-b/                 # Origin 3 (http://[::1]:8082) — Cedarline Suites (Sample: 84 cm door + lift -> PASS)
tests/
  accessproof.test.mjs     # 11 deterministic rule tests (pass, fail, missing, stale, conflict, units, malformed)
  direct-capture.test.mjs  # Tests direct verbatim capture, live re-verification, versioned follow-up, Hotel A vs B
docs/
  adding-real-venues.md    # How to swap in 1–2 real venues + deploy 3 separate HTTPS origins
```

## Run the 3-Origin Local Demo
Requires Node.js 22+ and a local clone of `cognizant-ai-labs/agentic-web` at `D:\agentic-web`.

```powershell
# Terminal 1 — AccessCheck (Origin 1)
node D:\agentic-web\skills\agentify-website\scripts\serve_site.mjs D:\accesscheck\sites\accesscheck --port 8080 --open-as 127.0.0.1

# Terminal 2 — Harborcrest Inn / Hotel A (Origin 2)
node D:\agentic-web\skills\agentify-website\scripts\serve_site.mjs D:\accesscheck\sites\hotel-a --port 8081 --open-as localhost

# Terminal 3 — Cedarline Suites / Hotel B (Origin 3)
node D:\agentic-web\skills\agentify-website\scripts\serve_site.mjs D:\accesscheck\sites\hotel-b --host ::1 --port 8082
```

Open `http://127.0.0.1:8080/`, expand **⚙ AI model settings**, add your LLM provider key (Otari default, OpenRouter, or OpenAI-compatible), and click **Compare both hotels**. Approve the consent card for each hotel origin to watch the browser fetch and execute each peer network directly, lock the unmodified bridge evidence into `accessproof.js`, and render:
- **Harborcrest Inn (Hotel A — Sample):** `NOT RECOMMENDED` (`FAIL` on `74 cm` vs `80 cm` + `CONFLICT` vs blanket accessibility claim) with an approved follow-up question.
- **Cedarline Suites (Hotel B — Sample):** `RECOMMENDED` (`PASS` on `84 cm`, step-free entrance, and operational lift access).

## Run Tests & Checks
```powershell
node --test tests\*.test.mjs
node D:\agentic-web\skills\agentify-website\scripts\check_partner.mjs http://localhost:8081/harborcrest_inn --origin http://127.0.0.1:8080
node D:\agentic-web\skills\agentify-website\scripts\check_partner.mjs http://[::1]:8082/cedarline_suites --origin http://127.0.0.1:8080
node D:\agentic-web\conformance\check_site.mjs http://127.0.0.1:8080/ --local-site --scripted-only
```
