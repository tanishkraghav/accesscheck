# Adding Real Venues & Deploying to 3 Separate HTTPS Origins

## 1. Replacing Sample Demo Data with 1–2 Real Venues
Each hotel site keeps its evidence inside `js/venue-data.js`. To replace a sample hotel with a real venue checked alongside a wheelchair user:

1. Measure the **exact narrowest clear opening** (between jamb stop and open door edge at 90°), step-free entrance threshold, and lift/elevator access (operational status, clear door width, internal cab size).
2. Take clear photos (with tape measure visible) and place them in `evidence/` (removing the `SAMPLE DEMO EVIDENCE` label).
3. Update `js/venue-data.js`:
   - Set `sampleData: false`
   - Update `venueName`, `contactEmail`, `claims[]` (actual public listing text), and each `evidence[]` entry (`location`, `measurement`, `unit`, `inspectionDate`, `source.name`, `source.type`, `evidenceUrl`).
   - If a feature **could not be verified**, **omit the record** rather than guessing — `accessproof.js` will mark it `UNKNOWN`, block a green recommendation, and generate a grounded follow-up question.
4. Remove the `SAMPLE DEMO DATA` banner from that venue's `index.html`.
5. Run `node --test tests\*.test.mjs` to verify everything cleanly.

## 2. Deploying to 3 Separate HTTPS Origins (CORS Enabled)
Each site includes ready-to-use CORS configs (`_headers` for Cloudflare Pages / Netlify, and `vercel.json` for Vercel). Deploy each folder as its own separate project so each gets its own HTTPS origin:

- **Origin 1:** `sites/accesscheck` → e.g. `https://accesscheck-app.pages.dev`
- **Origin 2:** `sites/hotel-a` → e.g. `https://harborcrest-sample.pages.dev`
- **Origin 3:** `sites/hotel-b` → e.g. `https://cedarline-sample.pages.dev`

Before deploying Origin 1, update the two peer URLs (`localhost:8081` → Hotel A HTTPS origin, `[::1]:8082` → Hotel B HTTPS origin) in:
1. `sites/accesscheck/agent-manifest.json` (`allowed_peers`)
2. `sites/accesscheck/accesscheck.hocon` (`link_labels` and `tools`)
3. `sites/accesscheck/links.json`
4. `sites/accesscheck/js/app.js` (`PEER_VENUES`)

Then rebuild all networks and run the live conformance check:
```powershell
node D:\agentic-web\skills\agentify-website\scripts\build_network.mjs sites\accesscheck\accesscheck.hocon --manifest sites\accesscheck\agent-manifest.json
node D:\agentic-web\skills\agentify-website\scripts\build_network.mjs sites\hotel-a\harborcrest_inn.hocon --manifest sites\hotel-a\agent-manifest.json
node D:\agentic-web\skills\agentify-website\scripts\build_network.mjs sites\hotel-b\cedarline_suites.hocon --manifest sites\hotel-b\agent-manifest.json

# After deploying all 3 origins:
node D:\agentic-web\conformance\check_site.mjs https://<accesscheck-origin>/
```
*(Optional: set `CONFORMANCE_OTARI_API_KEY` to also verify the one live model request.)*
