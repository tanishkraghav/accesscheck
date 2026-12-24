import {
  DEFAULT_ACCEPTED_SOURCES,
  DEFAULT_MAX_AGE_DAYS,
  parseIsoDate,
  todayUtcIso,
  verifyEvidencePayload,
} from "./accessproof.js";
import { SAMPLE_PREVIEW_BUNDLES } from "./sample-preview.js";

// Peer hotel directory shown before any origin is contacted.
// Zero evidence or verdicts are pre-loaded; everything starts unverified.
export const PEER_VENUES = Object.freeze([
  {
    venueId: "hotel-a",
    venueName: "Harborcrest Inn",
    networkName: "harborcrest_inn",
    origin: "https://accesscheck-hotel-a.vercel.app",
    networkUrl: "https://accesscheck-hotel-a.vercel.app/harborcrest_inn",
    slyDataKey: "harborcrest_bundle",
    contactEmail: "accessibility@harborcrest-sample.example",
    sampleData: true,
  },
  {
    venueId: "hotel-b",
    venueName: "Cedarline Suites",
    networkName: "cedarline_suites",
    origin: "https://accesscheck-hotel-b.vercel.app",
    networkUrl: "https://accesscheck-hotel-b.vercel.app/cedarline_suites",
    slyDataKey: "cedarline_bundle",
    contactEmail: "accessibility@cedarline-sample.example",
    sampleData: true,
  },
]);

/**
 * Pure helper used by site.js (and unit-tested in Node) to bind a bridge receipt
 * strictly to its declared peer origin and venueId — preventing cross-origin spoofing.
 */
export function matchPeerEvidenceReceipt(receipt, peers = PEER_VENUES) {
  if (!receipt || receipt.status !== "succeeded" || typeof receipt.action !== "string") {
    return null;
  }
  let actionUrl;
  try {
    actionUrl = new URL(receipt.action);
  } catch {
    return null;
  }
  if (actionUrl.hash !== "#get_accessibility_evidence") {
    return null;
  }
  const peer = peers.find((p) => p.origin === actionUrl.origin);
  if (!peer) {
    return { ok: false, reason: `Ignoring evidence from unexpected origin ${actionUrl.origin}.` };
  }
  const rawBundle = (peer.slyDataKey && receipt.slyData?.[peer.slyDataKey]) || receipt.result;
  if (!rawBundle || typeof rawBundle !== "object" || Array.isArray(rawBundle)) {
    return { ok: false, reason: `Bridge response from ${peer.origin} was not a valid object.` };
  }
  if (rawBundle.venueId !== peer.venueId) {
    return {
      ok: false,
      reason: `Origin ${peer.origin} returned venueId "${String(rawBundle.venueId)}", expected "${peer.venueId}". Rejected to prevent spoofing.`,
    };
  }
  return {
    ok: true,
    peer,
    bundle: {
      ...rawBundle,
      venueId: peer.venueId,
      origin: peer.origin,
    },
    actionRef: receipt.action,
  };
}

// Inline SVG status icons (no emoji/unicode inconsistency, hidden beside visible text).
const ICON_PATHS = {
  pass: '<path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  fail: '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/>',
  conflict: '<path d="M12 3l9.5 17H2.5L12 3zm0 6v5m0 3.2v.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  stale: '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
  unknown: '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M9.5 9.2a2.5 2.5 0 014.8.8c0 1.6-2.3 2-2.3 3.5M12 16.8v.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
};

const STATUS_META = {
  pass: { icon: "pass", label: "PASS", cls: "badge-pass" },
  fail: { icon: "fail", label: "FAIL", cls: "badge-fail" },
  conflict: { icon: "conflict", label: "CONFLICT", cls: "badge-conflict" },
  stale: { icon: "stale", label: "STALE", cls: "badge-stale" },
  unknown: { icon: "unknown", label: "UNKNOWN", cls: "badge-unknown" },
};

const VERDICT_META = {
  recommended: { icon: "pass", label: "RECOMMENDED (VERIFIED PASS)", cls: "badge-pass" },
  not_recommended: { icon: "fail", label: "NOT RECOMMENDED", cls: "badge-fail" },
  needs_verification: { icon: "stale", label: "NEEDS VERIFICATION", cls: "badge-stale" },
};

const FLAG_LABELS = {
  unverified_contradiction: "Note: an unverified guest/self report disagrees with this passing measurement.",
  has_future_records: "Note: another record for this feature has a future inspection date and was excluded.",
  has_invalid_records: "Note: another record for this feature failed validation and was excluded.",
  unsubstantiated_claim: "Hotel makes a claim about this feature, but no verified evidence was published.",
  stale_failing_measurement: "The outdated record also failed your requirement.",
  future_inspection_date: "Inspection date is in the future and cannot be trusted.",
  unverified_source: "Source type is not accepted as verified proof.",
};

function makeBadge(doc, meta) {
  const span = doc.createElement("span");
  span.className = `badge ${meta.cls}`;
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICON_PATHS[meta.icon] || ICON_PATHS.unknown;
  span.append(svg, doc.createTextNode(meta.label));
  return span;
}

function buildRulesFromConfig(cfg) {
  const rules = [
    {
      feature: "bathroom_door_clear_width",
      label: "Bathroom door clear width",
      operator: "gte",
      value: cfg.minBathroomDoorCm,
      unit: "cm",
      required: true,
    },
  ];
  if (cfg.requireStepFreeEntrance) {
    rules.push({
      feature: "step_free_entrance",
      label: "Step-free entrance",
      operator: "eq",
      value: true,
      unit: "boolean",
      required: true,
    });
  }
  if (cfg.requireLiftAccess) {
    rules.push({
      feature: "lift_access",
      label: "Lift / elevator access",
      operator: "eq",
      value: true,
      unit: "boolean",
      required: true,
    });
  }
  return rules;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export class AccessCheckPage {
  constructor(doc = typeof document !== "undefined" ? document : null) {
    this.doc = doc;
    this.version = 1;
    this.requirements = {
      minBathroomDoorCm: 80,
      requireStepFreeEntrance: true,
      requireLiftAccess: true,
      maxAgeDays: DEFAULT_MAX_AGE_DAYS,
      asOfDate: todayUtcIso(),
      acceptedSources: [...DEFAULT_ACCEPTED_SOURCES],
    };
    this.capturedBundles = new Map();
    this.reports = new Map();
    this.inquiries = [];
    this.lastAnnouncement = "";
  }

  bumpVersion() {
    this.version += 1;
  }

  setReport(venueId, report, captureSource, capturedAt, expectedOrigin = null) {
    const stored = { ...report, captureSource, capturedAt, expectedOrigin };
    this.reports.set(venueId, stored);
    return stored;
  }

  getRulesConfig() {
    return {
      asOfDate: this.requirements.asOfDate,
      maxAgeDays: this.requirements.maxAgeDays,
      acceptedSources: [...this.requirements.acceptedSources],
      rules: buildRulesFromConfig(this.requirements),
    };
  }

  siteState() {
    return {
      version: this.version,
      requirements: {
        ...this.requirements,
        acceptedSources: [...this.requirements.acceptedSources],
      },
      knownPeers: PEER_VENUES.map((p) => ({
        venueId: p.venueId,
        venueName: p.venueName,
        origin: p.origin,
        networkUrl: p.networkUrl,
        contactEmail: p.contactEmail,
        sampleData: p.sampleData,
        checked: this.capturedBundles.has(p.venueId),
      })),
      capturedVenueIds: [...this.capturedBundles.keys()],
      reports: [...this.reports.values()].map(cloneJson),
      inquiries: this.inquiries.map((i) => ({ ...i })),
    };
  }

  announce(message) {
    this.lastAnnouncement = message;
    const el = this.doc?.querySelector("#live-status");
    if (el) el.textContent = message;
  }

  updateRequirements(input = {}) {
    const next = { ...this.requirements };
    if (input.minBathroomDoorCm !== undefined) {
      const n = Number(input.minBathroomDoorCm);
      if (!Number.isFinite(n) || n < 30 || n > 200) {
        return { ok: false, field: "req-door-cm", reason: "Minimum bathroom door width must be between 30 and 200 cm." };
      }
      next.minBathroomDoorCm = n;
    }
    if (input.requireStepFreeEntrance !== undefined) {
      next.requireStepFreeEntrance = Boolean(input.requireStepFreeEntrance);
    }
    if (input.requireLiftAccess !== undefined) {
      next.requireLiftAccess = Boolean(input.requireLiftAccess);
    }
    if (input.maxAgeDays !== undefined) {
      const days = Number(input.maxAgeDays);
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        return { ok: false, field: "req-max-age", reason: "Max evidence age must be between 1 and 3650 days." };
      }
      next.maxAgeDays = Math.floor(days);
    }
    if (input.asOfDate !== undefined) {
      if (parseIsoDate(input.asOfDate) === null) {
        return { ok: false, field: "req-as-of", reason: "Reference date must be a real calendar date in YYYY-MM-DD format." };
      }
      next.asOfDate = input.asOfDate;
    }

    this.requirements = next;
    this.bumpVersion();

    for (const [venueId, entry] of this.capturedBundles.entries()) {
      const report = verifyEvidencePayload(entry.bundle, this.getRulesConfig(), {
        expectedOrigin: entry.expectedOrigin || null,
      });
      if (report.ok) {
        this.setReport(venueId, report, entry.captureSource, entry.capturedAt, entry.expectedOrigin);
      }
    }

    this.render();
    this.announce(`Requirements updated (door >= ${next.minBathroomDoorCm} cm, max age ${next.maxAgeDays} days). Re-verified ${this.reports.size} loaded venue(s).`);
    return {
      ok: true,
      version: this.version,
      requirements: { ...this.requirements },
      reports: [...this.reports.values()].map(cloneJson),
    };
  }

  /**
   * Called directly by site.js after matchPeerEvidenceReceipt validates origin & venueId.
   * Validates BEFORE storing so a malformed response can never clobber valid evidence.
   */
  capturePeerBundle(bundle, actionRef, options = {}) {
    if (!bundle || typeof bundle !== "object" || !bundle.venueId) {
      return { ok: false, reason: "Captured peer payload did not contain a venueId." };
    }
    const clean = cloneJson(bundle);
    const expectedOrigin = options.expectedOrigin || null;
    if (expectedOrigin) clean.origin = expectedOrigin;

    const report = verifyEvidencePayload(clean, this.getRulesConfig(), { expectedOrigin });
    if (!report.ok) {
      this.announce(`Rejected invalid evidence bundle from ${clean.venueId}: ${report.reason}`);
      return report;
    }

    const captureSource = "direct_peer_bridge";
    const capturedAt = new Date().toISOString();
    this.capturedBundles.set(clean.venueId, { bundle: clean, captureSource, actionRef, capturedAt, expectedOrigin });
    this.bumpVersion();
    const stored = this.setReport(clean.venueId, report, captureSource, capturedAt, expectedOrigin);
    this.render();
    this.announce(`Verified ${clean.venueName} directly from peer bridge: ${report.overallVerdict.replace(/_/g, " ").toUpperCase()}.`);
    return cloneJson(stored);
  }

  /**
   * Local site action: verifies a venue.
   * Always prefers verbatim peer bridge data when captured so the AI cannot alter numbers.
   */
  verifyVenue({ venueId, bundle } = {}) {
    if (!venueId && (!bundle || !bundle.venueId)) {
      return { ok: false, reason: "Provide a venueId (such as hotel-a) after loading the peer agent, or pass an AccessProof bundle." };
    }
    const id = venueId || bundle.venueId;
    const captured = this.capturedBundles.get(id);
    if (captured) {
      const report = verifyEvidencePayload(captured.bundle, this.getRulesConfig(), {
        expectedOrigin: captured.expectedOrigin || null,
      });
      if (!report.ok) return report;
      const stored = this.setReport(id, report, captured.captureSource, captured.capturedAt, captured.expectedOrigin);
      this.render();
      return {
        ...cloneJson(stored),
        note: "Verified from verbatim peer bridge data captured directly by browser code (not LLM-copied text).",
      };
    }

    if (!bundle) {
      return {
        ok: false,
        reason: `No verbatim evidence has been captured yet from ${id}. Ask the hotel peer agent first so the visitor approves consent and the bridge returns raw evidence.`,
      };
    }

    const clean = cloneJson(bundle);
    const report = verifyEvidencePayload(clean, this.getRulesConfig());
    if (!report.ok) return report;
    const capturedAt = new Date().toISOString();
    this.capturedBundles.set(clean.venueId, { bundle: clean, captureSource: "direct_payload", capturedAt, expectedOrigin: null });
    this.bumpVersion();
    const stored = this.setReport(clean.venueId, report, "direct_payload", capturedAt, null);
    this.render();
    this.announce(`Verified ${clean.venueName}: ${report.overallVerdict.replace(/_/g, " ").toUpperCase()}.`);
    return cloneJson(stored);
  }

  /**
   * Load bundled sample preview results locally (no API key or cross-origin contact)
   * when a visitor/judge explicitly clicks "View sample result".
   */
  loadSamplePreview(bundles = SAMPLE_PREVIEW_BUNDLES) {
    const captureSource = "sample_preview";
    const capturedAt = new Date().toISOString();
    const loaded = [];
    for (const raw of bundles) {
      const clean = cloneJson(raw);
      const report = verifyEvidencePayload(clean, this.getRulesConfig(), {
        expectedOrigin: clean.origin || null,
      });
      if (!report.ok) continue;
      this.capturedBundles.set(clean.venueId, {
        bundle: clean,
        captureSource,
        actionRef: null,
        capturedAt,
        expectedOrigin: clean.origin || null,
      });
      loaded.push(this.setReport(clean.venueId, report, captureSource, capturedAt, clean.origin || null));
    }
    this.bumpVersion();
    this.render();
    this.announce(
      `Loaded sample preview for ${loaded.length} venues (no API key or peer call made): Harborcrest Inn is NOT RECOMMENDED; Cedarline Suites is RECOMMENDED.`
    );
    return loaded.map(cloneJson);
  }

  /**
   * Clear loaded venue results back to the initial unchecked state.
   */
  clearResults() {
    this.capturedBundles.clear();
    this.reports.clear();
    this.bumpVersion();
    this.render();
    this.announce("Cleared loaded results. No venue has been contacted yet.");
  }

  checkRequirementChange(input = {}) {
    const next = { ...this.requirements };
    const changes = [];
    let weakens = false;

    if (input.minBathroomDoorCm !== undefined) {
      const n = Number(input.minBathroomDoorCm);
      if (!Number.isFinite(n) || n < 30 || n > 200) {
        return { ok: false, field: "req-door-cm", reason: "Minimum bathroom door width must be between 30 and 200 cm." };
      }
      if (n !== next.minBathroomDoorCm) {
        if (n < next.minBathroomDoorCm) weakens = true;
        changes.push(`Minimum bathroom door width: ${next.minBathroomDoorCm} cm → ${n} cm`);
        next.minBathroomDoorCm = n;
      }
    }
    if (input.requireStepFreeEntrance !== undefined) {
      const val = Boolean(input.requireStepFreeEntrance);
      if (val !== next.requireStepFreeEntrance) {
        if (!val) weakens = true;
        changes.push(`Step-free entrance required: ${next.requireStepFreeEntrance ? "Yes" : "No"} → ${val ? "Yes" : "No"}`);
        next.requireStepFreeEntrance = val;
      }
    }
    if (input.requireLiftAccess !== undefined) {
      const val = Boolean(input.requireLiftAccess);
      if (val !== next.requireLiftAccess) {
        if (!val) weakens = true;
        changes.push(`Lift / elevator access required: ${next.requireLiftAccess ? "Yes" : "No"} → ${val ? "Yes" : "No"}`);
        next.requireLiftAccess = val;
      }
    }
    if (input.maxAgeDays !== undefined) {
      const days = Number(input.maxAgeDays);
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        return { ok: false, field: "req-max-age", reason: "Max evidence age must be between 1 and 3650 days." };
      }
      const floored = Math.floor(days);
      if (floored !== next.maxAgeDays) {
        if (floored > next.maxAgeDays) weakens = true;
        changes.push(`Max evidence age: ${next.maxAgeDays} days → ${floored} days`);
        next.maxAgeDays = floored;
      }
    }
    if (input.asOfDate !== undefined) {
      if (parseIsoDate(input.asOfDate) === null) {
        return { ok: false, field: "req-as-of", reason: "Reference date must be a real calendar date in YYYY-MM-DD format." };
      }
      if (input.asOfDate !== next.asOfDate) {
        changes.push(`Reference date (as of): ${next.asOfDate} → ${input.asOfDate}`);
        next.asOfDate = input.asOfDate;
      }
    }

    return { ok: true, next, changes, weakens };
  }

  checkFollowupInquiry(args = {}) {
    const venueId = typeof args.venueId === "string" ? args.venueId.trim() : "";
    const recipient = typeof args.recipient === "string" ? args.recipient.trim() : "";
    const question = typeof args.question === "string" ? args.question.trim() : "";
    const expectedVersion = args.expectedVersion;

    if (!venueId) return { ok: false, field: "venueId", reason: "Missing venueId." };
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return { ok: false, field: "recipient", reason: "Provide a valid recipient email address." };
    }
    if (question.length < 10) {
      return { ok: false, field: "question", reason: "Follow-up question must be at least 10 characters." };
    }
    if (!Number.isInteger(expectedVersion) || expectedVersion !== this.version) {
      return {
        ok: false,
        field: "expectedVersion",
        reason: `Page state changed (expected integer version ${String(expectedVersion)}, current ${this.version}). Read site state again before submitting.`,
      };
    }

    const report = this.reports.get(venueId);
    const peer = PEER_VENUES.find((p) => p.venueId === venueId);
    const venueName = report?.venueName || peer?.venueName || venueId;
    return {
      ok: true,
      inquiry: { venueId, venueName, recipient, question, version: this.version },
    };
  }

  sendFollowupInquiry(args = {}) {
    const check = this.checkFollowupInquiry(args);
    if (!check.ok) return check;
    const receipt = {
      id: `INQ-${String(this.inquiries.length + 1).padStart(3, "0")}`,
      venueId: check.inquiry.venueId,
      venueName: check.inquiry.venueName,
      recipient: check.inquiry.recipient,
      question: check.inquiry.question,
      approvedAt: new Date().toISOString(),
      deliveryMode: "recorded_locally_demo",
    };
    this.inquiries.unshift(receipt);
    this.bumpVersion();
    this.render();
    this.announce(`Approved follow-up inquiry ${receipt.id} recorded for ${receipt.venueName}.`);
    return {
      ok: true,
      receipt,
      note: "Recorded as an approved local inquiry receipt. No external email was sent by this static demo site; use Copy or Open Mail App to send it.",
    };
  }

  render() {
    if (!this.doc) return;
    this.renderRequirementsInputs();
    this.renderVenues();
    this.renderReceipts();
  }

  renderRequirementsInputs() {
    const door = this.doc.querySelector("#req-door-cm");
    const step = this.doc.querySelector("#req-step-free");
    const lift = this.doc.querySelector("#req-lift");
    const age = this.doc.querySelector("#req-max-age");
    const date = this.doc.querySelector("#req-as-of");
    if (door && this.doc.activeElement !== door) door.value = String(this.requirements.minBathroomDoorCm);
    if (step) step.checked = this.requirements.requireStepFreeEntrance;
    if (lift) lift.checked = this.requirements.requireLiftAccess;
    if (age && this.doc.activeElement !== age) age.value = String(this.requirements.maxAgeDays);
    if (date && this.doc.activeElement !== date) date.value = this.requirements.asOfDate;
  }

  renderVenues() {
    const grid = this.doc.querySelector("#venue-grid");
    if (!grid) return;
    grid.innerHTML = "";

    const resetBtn = this.doc.querySelector("#btn-reset-results");
    if (resetBtn) resetBtn.hidden = this.reports.size === 0;

    const ids = new Set([
      ...PEER_VENUES.map((p) => p.venueId),
      ...this.reports.keys(),
    ]);

    for (const venueId of ids) {
      const peer = PEER_VENUES.find((p) => p.venueId === venueId);
      const report = this.reports.get(venueId);
      const card = this.doc.createElement("article");
      card.className = `venue-card${report ? ` verdict-${report.overallVerdict}` : ""}`;
      card.setAttribute("data-venue-id", venueId);

      const head = this.doc.createElement("div");
      head.className = "venue-head";
      const titleWrap = this.doc.createElement("div");
      titleWrap.className = "venue-title-wrap";
      const h3 = this.doc.createElement("h3");
      h3.textContent = report?.venueName || peer?.venueName || venueId;
      const originDiv = this.doc.createElement("div");
      originDiv.className = "venue-origin";
      originDiv.textContent = report?.origin || peer?.origin || "External bundle";
      titleWrap.append(h3, originDiv);

      const badgeWrap = this.doc.createElement("div");
      badgeWrap.className = "venue-badge-stack";
      if (report) {
        badgeWrap.append(makeBadge(this.doc, VERDICT_META[report.overallVerdict] || STATUS_META.unknown));
      } else {
        badgeWrap.append(makeBadge(this.doc, { icon: "unknown", label: "NOT CHECKED", cls: "badge-unknown" }));
      }
      if ((report?.sampleData ?? peer?.sampleData) === true) {
        const sp = this.doc.createElement("span");
        sp.className = "sample-pill";
        sp.textContent = "Sample Demo Data";
        badgeWrap.append(sp);
      }
      head.append(titleWrap, badgeWrap);
      card.append(head);

      if (!report) {
        const msg = this.doc.createElement("p");
        msg.className = "empty-note";
        msg.textContent = "No evidence loaded yet. Ask the AccessCheck assistant below to check this venue — your browser will ask for consent before contacting its origin.";
        card.append(msg);
        grid.append(card);
        continue;
      }

      const cap = this.doc.createElement("div");
      cap.className = "capture-tag";
      if (report.captureSource === "direct_peer_bridge") {
        cap.textContent = "Verified directly from peer bridge (code-locked, not AI-copied)";
      } else if (report.captureSource === "sample_preview") {
        cap.textContent = "Sample preview — bundled local data (no API key or peer call made)";
      } else {
        cap.textContent = "Verified from structured AccessProof payload by deterministic code";
      }
      card.append(cap);

      const verdictNote = this.doc.createElement("p");
      verdictNote.className = "verdict-reason";
      verdictNote.textContent = report.overallReason;
      card.append(verdictNote);

      if (report.claims?.length) {
        const claimBox = this.doc.createElement("div");
        claimBox.className = "claim-box";
        const cLabel = this.doc.createElement("strong");
        cLabel.textContent = "Venue marketing claim: ";
        const text = report.claims
          .map((c) => `“${c.statement || c.feature || String(c.claimedValue ?? "")}”`)
          .join(" · ");
        claimBox.append(cLabel, this.doc.createTextNode(text));
        card.append(claimBox);
      }

      for (const c of report.overallConflicts || []) {
        const alert = this.doc.createElement("div");
        alert.className = "conflict-alert";
        alert.setAttribute("role", "alert");
        alert.textContent = `CLAIM CONFLICT: ${c.summary}`;
        card.append(alert);
      }

      const ul = this.doc.createElement("ul");
      ul.className = "rule-list";
      for (const r of report.results) {
        const li = this.doc.createElement("li");
        li.className = "rule-item";
        const top = this.doc.createElement("div");
        top.className = "rule-top";
        const name = this.doc.createElement("strong");
        name.textContent = r.label;
        const badges = this.doc.createElement("div");
        badges.className = "rule-badges";
        badges.append(makeBadge(this.doc, STATUS_META[r.status] || STATUS_META.unknown));
        if (r.conflicts?.length && r.status !== "conflict") {
          badges.append(makeBadge(this.doc, STATUS_META.conflict));
        }
        top.append(name, badges);
        li.append(top);

        const reqLine = this.doc.createElement("div");
        reqLine.className = "rule-detail tabular";
        reqLine.textContent = `Required: ${r.requiredSummary} · Measured: ${r.measuredSummary}`;
        li.append(reqLine);

        if (r.selectedRecord) {
          const recLine = this.doc.createElement("div");
          recLine.className = "rule-detail";
          recLine.textContent = `Location: ${r.selectedRecord.location} · Inspected: ${r.selectedRecord.inspectionDate} · Source: ${r.selectedRecord.source.name} (${r.selectedRecord.source.type})`;
          li.append(recLine);

          if (r.selectedRecord.evidenceUrl) {
            const a = this.doc.createElement("a");
            a.className = "rule-link";
            a.href = r.selectedRecord.evidenceUrl;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = "Inspect evidence record";
            li.append(a);
          }
        } else {
          const why = this.doc.createElement("div");
          why.className = "rule-detail";
          why.textContent = r.reason;
          li.append(why);
        }

        for (const flag of r.flags || []) {
          if (FLAG_LABELS[flag]) {
            const fn = this.doc.createElement("div");
            fn.className = "rule-flag";
            fn.textContent = FLAG_LABELS[flag];
            li.append(fn);
          }
        }

        ul.append(li);
      }
      card.append(ul);

      if (report.followupQuestions?.length) {
        const fu = this.doc.createElement("div");
        fu.className = "followup-box";
        const fh = this.doc.createElement("strong");
        fh.textContent = "Suggested follow-up question (needs your approval):";
        fu.append(fh);
        for (const q of report.followupQuestions) {
          const qp = this.doc.createElement("p");
          qp.textContent = q.question;
          const btn = this.doc.createElement("button");
          btn.type = "button";
          btn.className = "btn";
          btn.textContent = `Review & approve follow-up for ${report.venueName}`;
          btn.addEventListener("click", () => {
            this.onApproveFollowupClick?.({
              venueId: report.venueId,
              recipient: report.contactEmail || peer?.contactEmail || "accessibility@example.com",
              question: q.question,
              expectedVersion: this.version,
            }, btn);
          });
          fu.append(qp, btn);
        }
        card.append(fu);
      }

      grid.append(card);
    }
  }

  renderReceipts() {
    const list = this.doc.querySelector("#receipt-list");
    if (!list) return;
    list.innerHTML = "";
    if (!this.inquiries.length) {
      const p = this.doc.createElement("p");
      p.className = "empty-note";
      p.textContent = "No approved follow-up inquiries yet.";
      list.append(p);
      return;
    }
    for (const item of this.inquiries) {
      const li = this.doc.createElement("li");
      li.className = "receipt-item";
      const strong = this.doc.createElement("strong");
      strong.textContent = `${item.id} · ${item.venueName} → ${item.recipient}`;
      const body = this.doc.createElement("div");
      body.className = "receipt-body";
      body.textContent = item.question;
      const meta = this.doc.createElement("div");
      meta.className = "rule-detail";
      meta.textContent = `Approved ${item.approvedAt} · Local demo receipt (no email sent automatically).`;
      const actions = this.doc.createElement("div");
      actions.className = "receipt-actions";
      const copyBtn = this.doc.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-secondary";
      copyBtn.textContent = "Copy message";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(item.question);
          copyBtn.textContent = "Copied!";
          setTimeout(() => { copyBtn.textContent = "Copy message"; }, 1800);
        } catch {
          copyBtn.textContent = "Copy unavailable";
        }
      });
      const mail = this.doc.createElement("a");
      mail.className = "btn btn-secondary";
      mail.href = `mailto:${encodeURIComponent(item.recipient)}?subject=${encodeURIComponent(`Accessibility verification — ${item.venueName}`)}&body=${encodeURIComponent(item.question)}`;
      mail.textContent = "Open in mail app";
      actions.append(copyBtn, mail);
      li.append(strong, body, meta, actions);
      list.append(li);
    }
  }
}

export class App {
  static page = new AccessCheckPage();
}
