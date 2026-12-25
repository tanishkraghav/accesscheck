import test from "node:test";
import assert from "node:assert/strict";
import { AccessCheckPage, PEER_VENUES, matchPeerEvidenceReceipt } from "../sites/accesscheck/js/app.js";
import { registerActions } from "../sites/accesscheck/site-actions.js";
import { getEvidenceBundle as getHotelABundle } from "../sites/hotel-a/js/venue-data.js";
import { getEvidenceBundle as getHotelBBundle } from "../sites/hotel-b/js/venue-data.js";

test("direct peer capture ignores AI-altered bundle and verifies verbatim hotel-a 74 cm measurement", () => {
  const page = new AccessCheckPage(null);
  page.updateRequirements({ asOfDate: "2026-12-23", minBathroomDoorCm: 80 });

  // Simulate site.js capturing the verbatim bundle directly from Hotel A's HTTP bridge.
  const rawHotelA = getHotelABundle("http://localhost:8081");
  const capturedReport = page.capturePeerBundle(rawHotelA, "http://localhost:8081/harborcrest_inn#get_accessibility_evidence");
  assert.equal(capturedReport.ok, true);
  assert.equal(capturedReport.overallVerdict, "not_recommended");
  assert.equal(capturedReport.canRecommend, false);

  // Even if an AI tried to pass a hallucinated 92 cm passing bundle for hotel-a,
  // verifyVenue MUST ignore it and verify the verbatim captured 74 cm data.
  const hallucinatedBundle = structuredClone(rawHotelA);
  hallucinatedBundle.evidence[0].measurement = 92;
  const recheck = page.verifyVenue({ venueId: "hotel-a", bundle: hallucinatedBundle });
  assert.equal(recheck.ok, true);
  assert.equal(recheck.overallVerdict, "not_recommended");
  assert.equal(recheck.canRecommend, false);
  const bath = recheck.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "fail");
  assert.equal(bath.selectedRecord.measurement, 74);
  assert.equal(bath.conflicts[0].type, "claim_contradiction");
});

test("changing visitor requirement from 80 cm to 70 cm re-verifies captured data deterministically", () => {
  const page = new AccessCheckPage(null);
  page.updateRequirements({ asOfDate: "2026-12-23", minBathroomDoorCm: 80 });
  page.capturePeerBundle(getHotelABundle("http://localhost:8081"), "http://localhost:8081/harborcrest_inn#get_accessibility_evidence");

  const updated = page.updateRequirements({ minBathroomDoorCm: 70 });
  assert.equal(updated.ok, true);
  const report = updated.reports.find((r) => r.venueId === "hotel-a");
  assert.equal(report.overallVerdict, "recommended");
  assert.equal(report.canRecommend, true);
});

test("follow-up inquiry checks expectedVersion and creates receipt only when valid", () => {
  const page = new AccessCheckPage(null);
  const before = page.siteState().version;
  const bad = page.sendFollowupInquiry({
    venueId: "hotel-a",
    recipient: "not-an-email",
    question: "Can you confirm a room with an 80 cm door?",
    expectedVersion: before,
  });
  assert.equal(bad.ok, false);

  const good = page.sendFollowupInquiry({
    venueId: "hotel-a",
    recipient: "accessibility@harborcrest-sample.example",
    question: "Do you have a room with a bathroom door clear opening >= 80 cm?",
    expectedVersion: before,
  });
  assert.equal(good.ok, true);
  assert.equal(good.receipt.id, "INQ-001");
  assert.equal(page.inquiries.length, 1);

  const staleVersion = page.sendFollowupInquiry({
    venueId: "hotel-a",
    recipient: "accessibility@harborcrest-sample.example",
    question: "Another question with stale expected version.",
    expectedVersion: before,
  });
  assert.equal(staleVersion.ok, false);
});

test("Hotel B (Cedarline Suites) passes deterministically alongside failing Hotel A", () => {
  const page = new AccessCheckPage(null);
  page.updateRequirements({ asOfDate: "2026-12-23", minBathroomDoorCm: 80 });

  const reportA = page.capturePeerBundle(
    getHotelABundle("http://localhost:8081"),
    "http://localhost:8081/harborcrest_inn#get_accessibility_evidence"
  );
  const reportB = page.capturePeerBundle(
    getHotelBBundle("http://[::1]:8082"),
    "http://[::1]:8082/cedarline_suites#get_accessibility_evidence"
  );

  assert.equal(reportA.overallVerdict, "not_recommended");
  assert.equal(reportA.canRecommend, false);
  assert.equal(reportB.overallVerdict, "recommended");
  assert.equal(reportB.canRecommend, true);
  assert.ok(reportB.results.every((r) => r.status === "pass"));
});

test("matchPeerEvidenceReceipt blocks cross-origin venueId spoofing and forged hashes", () => {
  const peerA = PEER_VENUES.find((p) => p.venueId === "hotel-a");
  const peerB = PEER_VENUES.find((p) => p.venueId === "hotel-b");
  const spoof = {
    status: "succeeded",
    action: `${peerA.networkUrl}#get_accessibility_evidence`,
    slyData: { cedarline_bundle: getHotelBBundle(peerB.origin) },
    result: getHotelBBundle(peerB.origin),
  };
  const res = matchPeerEvidenceReceipt(spoof);
  assert.equal(res.ok, false);
  assert.match(res.reason, /spoofing/i);

  const fakeHash = matchPeerEvidenceReceipt({
    status: "succeeded",
    action: `${peerA.networkUrl}#get_accessibility_evidence_fake`,
    result: getHotelABundle(peerA.origin),
  });
  assert.equal(fakeHash, null);

  const valid = matchPeerEvidenceReceipt({
    status: "succeeded",
    action: `${peerA.networkUrl}#get_accessibility_evidence`,
    slyData: { harborcrest_bundle: getHotelABundle(peerA.origin) },
    result: { venueId: "hotel-b" },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.bundle.venueId, "hotel-a");
  assert.equal(valid.bundle.origin, peerA.origin);
});

test("malformed peer bundle does not clobber valid captured evidence", () => {
  const page = new AccessCheckPage(null);
  page.updateRequirements({ asOfDate: "2026-12-23", minBathroomDoorCm: 80 });
  const good = page.capturePeerBundle(
    getHotelABundle("http://localhost:8081"),
    "http://localhost:8081/harborcrest_inn#get_accessibility_evidence",
    { expectedOrigin: "http://localhost:8081" }
  );
  assert.equal(good.ok, true);
  const versionBefore = page.siteState().version;

  const bad = page.capturePeerBundle({ venueId: "hotel-a", evidence: "broken" }, "http://localhost:8081/x#get_accessibility_evidence");
  assert.equal(bad.ok, false);
  assert.equal(page.siteState().version, versionBefore);
  assert.equal(page.verifyVenue({ venueId: "hotel-a" }).overallVerdict, "not_recommended");
});

test("updateRequirements rejects impossible calendar dates and checkFollowupInquiry requires integer expectedVersion", () => {
  const page = new AccessCheckPage(null);
  const badDate = page.updateRequirements({ asOfDate: "2026-02-31" });
  assert.equal(badDate.ok, false);
  assert.equal(badDate.field, "req-as-of");

  const missingVer = page.checkFollowupInquiry({
    venueId: "hotel-a",
    recipient: "desk@harborcrest-sample.example",
    question: "Can you verify the door width please?",
  });
  assert.equal(missingVer.ok, false);
  assert.equal(missingVer.field, "expectedVersion");

  const nanVer = page.checkFollowupInquiry({
    venueId: "hotel-a",
    recipient: "desk@harborcrest-sample.example",
    question: "Can you verify the door width please?",
    expectedVersion: "abc",
  });
  assert.equal(nanVer.ok, false);
});

test("loadSamplePreview loads Hotel A fail and Hotel B pass without API key, and clearResults resets", () => {
  const page = new AccessCheckPage(null);
  page.updateRequirements({ asOfDate: "2026-12-24" });
  const loaded = page.loadSamplePreview();
  assert.equal(loaded.length, 2);
  const hotelA = loaded.find((r) => r.venueId === "hotel-a");
  const hotelB = loaded.find((r) => r.venueId === "hotel-b");
  assert.equal(hotelA.captureSource, "sample_preview");
  assert.equal(hotelA.overallVerdict, "not_recommended");
  assert.equal(hotelB.captureSource, "sample_preview");
  assert.equal(hotelB.overallVerdict, "recommended");
  const lift = hotelB.results.find((r) => r.feature === "lift_access");
  assert.equal(lift.requiredSummary, "Yes");

  page.clearResults();
  assert.equal(page.siteState().reports.length, 0);
  assert.equal(page.siteState().capturedVenueIds.length, 0);
});

test("update_requirements is marked irreversible and checkRequirementChange flags weakening", () => {
  const registered = [];
  registerActions({ register: (def) => registered.push(def) });
  const updateAction = registered.find((a) => a.name === "update_requirements");
  assert.ok(updateAction);
  assert.equal(updateAction.effect, "irreversible");

  const page = new AccessCheckPage(null);
  const weaken = page.checkRequirementChange({ minBathroomDoorCm: 70 });
  assert.equal(weaken.ok, true);
  assert.equal(weaken.weakens, true);
  assert.match(weaken.changes[0], /80 cm → 70 cm/);

  const tighten = page.checkRequirementChange({ minBathroomDoorCm: 90 });
  assert.equal(tighten.ok, true);
  assert.equal(tighten.weakens, false);
});

test("raising minimum to 85 cm fails Cedarline (84 cm) with NO claim conflict, while Harborcrest still conflicts", () => {
  const page = new AccessCheckPage(null);
  page.updateRequirements({ asOfDate: "2026-12-26", minBathroomDoorCm: 80 });
  page.loadSamplePreview();

  const updated = page.updateRequirements({ minBathroomDoorCm: 85 });
  assert.equal(updated.ok, true);
  const hotelA = updated.reports.find((r) => r.venueId === "hotel-a");
  const hotelB = updated.reports.find((r) => r.venueId === "hotel-b");

  assert.equal(hotelA.overallVerdict, "not_recommended");
  assert.equal(hotelA.overallConflicts.length, 1);

  assert.equal(hotelB.overallVerdict, "not_recommended");
  assert.equal(hotelB.overallConflicts.length, 0);
  const bathB = hotelB.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bathB.status, "fail");
  assert.equal(bathB.conflicts.length, 0);
});
