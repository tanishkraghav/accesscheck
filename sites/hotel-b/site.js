import { getEvidenceBundle } from "./js/venue-data.js";

function renderEvidence() {
  const bundle = getEvidenceBundle();
  const list = document.querySelector("#evidence-list");
  if (!list) return;
  list.innerHTML = "";
  for (const item of bundle.evidence) {
    const li = document.createElement("li");
    li.className = "ev-item";
    const valueText = typeof item.measurement === "boolean"
      ? (item.measurement ? "Yes" : "No")
      : `${item.measurement} ${item.unit}`;
    const strong = document.createElement("strong");
    strong.textContent = `${item.location}: ${valueText}`;
    const meta = document.createElement("div");
    meta.className = "ev-meta";
    meta.textContent = `Inspected ${item.inspectionDate} · ${item.source.name} (${item.source.type})`;
    const link = document.createElement("a");
    link.href = item.evidenceUrl;
    link.textContent = "Open evidence diagram";
    li.append(strong, meta, link);
    list.append(li);
  }
}

async function startAssistant() {
  const status = document.querySelector("#assistant-status");
  try {
    const { boot } = await import("./runtime/index.js");
    const siteBase = new URL("./", import.meta.url).href;
    await boot("#agent-app", {
      originUrl: siteBase,
      sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    });
    if (status) status.textContent = "Cedarline Suites peer agent ready (Sample Demo Data).";
  } catch (err) {
    if (status) status.textContent = "Agent assistant unavailable; public evidence records remain readable above.";
    console.error("Hotel B boot failed", err);
  }
}

renderEvidence();
startAssistant();
