import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_REQUIREMENTS,
  verifyVenue,
  verifyEvidencePayload,
  validateRecord,
  toCm,
  formatMeasurement,
  formatRule,
} from "../sites/accesscheck/js/accessproof.js";

const AS_OF = "2026-12-23";

function makeRecord(overrides = {}) {
  return {
    id: "rec-1",
    venueId: "hotel-b",
    feature: "bathroom_door_clear_width",
    location: "Room 204 — bathroom door clear opening",
    measurement: 84,
    unit: "cm",
    evidenceUrl: "https://hotel.example/evidence/bath-door-204.svg",
    inspectionDate: "2026-10-01",
    source: {
      name: "Independent Access Audit",
      type: "independent_audit",
    },
    ...overrides,
  };
}

function makePassingBundle(overrides = {}) {
  return {
    venueId: "hotel-b",
    venueName: "Cedarline Suites",
    origin: "https://cedarline.example",
    contactEmail: "desk@cedarline.example",
    sampleData: true,
    claims: [
      {
        id: "claim-1",
        feature: "overall_accessibility",
        statement: "Step-free rooms with wide doorways and elevator access.",
        claimedValue: true,
        sourceType: "marketing_copy",
      },
    ],
    evidence: [
      makeRecord({ id: "bath-302", venueId: "hotel-b", measurement: 84, unit: "cm" }),
      makeRecord({
        id: "ent-main",
        venueId: "hotel-b",
        feature: "step_free_entrance",
        location: "Main street entrance",
        measurement: true,
        unit: "boolean",
        evidenceUrl: "https://hotel.example/evidence/entrance.svg",
        source: { name: "Staff Checklist", type: "staff_measurement" },
      }),
      makeRecord({
        id: "lift-1",
        venueId: "hotel-b",
        feature: "lift_access",
        location: "Lobby to Floor 3 lift",
        measurement: true,
        unit: "boolean",
        evidenceUrl: "https://hotel.example/evidence/lift.svg",
      }),
    ],
    ...overrides,
  };
}

test("unit conversion handles mm, cm, and in accurately", () => {
  assert.equal(toCm(800, "mm"), 80);
  assert.equal(toCm(80, "cm"), 80);
  assert.equal(toCm(30, "in"), 76.2);
  assert.equal(toCm(80, "meters"), null);
});

test("passing venue with fresh, sourced evidence is recommended", () => {
  const report = verifyVenue(makePassingBundle(), { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  assert.equal(report.ok, true);
  assert.equal(report.overallVerdict, "recommended");
  assert.equal(report.canRecommend, true);
  assert.equal(report.overallConflicts.length, 0);
  assert.equal(report.followupQuestions.length, 0);
  assert.ok(report.results.every((r) => r.status === "pass"));
});

test("Hotel A scenario: 74 cm bathroom door fails 80 cm and conflicts with blanket accessibility claim", () => {
  const bundle = makePassingBundle({
    venueId: "hotel-a",
    venueName: "Harborcrest Inn",
    claims: [
      {
        id: "claim-all",
        feature: "overall_accessibility",
        statement: "Fully wheelchair accessible guest rooms.",
        claimedValue: true,
        sourceType: "marketing_copy",
      },
    ],
    evidence: [
      makeRecord({ id: "bath-204", venueId: "hotel-a", measurement: 74, unit: "cm" }),
      makeRecord({
        id: "ent-a",
        venueId: "hotel-a",
        feature: "step_free_entrance",
        location: "Main entrance",
        measurement: true,
        unit: "boolean",
      }),
      makeRecord({
        id: "lift-a",
        venueId: "hotel-a",
        feature: "lift_access",
        location: "Main lobby lift",
        measurement: true,
        unit: "boolean",
      }),
    ],
  });

  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  assert.equal(report.overallVerdict, "not_recommended");
  assert.equal(report.canRecommend, false);

  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "fail");
  assert.equal(bath.conflicts.length, 1);
  assert.equal(bath.conflicts[0].type, "claim_contradiction");
  assert.equal(report.overallConflicts.length, 1);
  assert.equal(report.followupQuestions.length, 1);
  assert.match(report.followupQuestions[0].question, /74 cm/);
});

test("missing lift access produces unknown and blocks recommendation (never green)", () => {
  const bundle = makePassingBundle({
    claims: [
      {
        id: "claim-lift",
        feature: "lift_access",
        statement: "Elevator access to all floors.",
        claimedValue: true,
        sourceType: "marketing_copy",
      },
    ],
    evidence: makePassingBundle().evidence.filter((r) => r.feature !== "lift_access"),
  });

  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  assert.equal(report.overallVerdict, "needs_verification");
  assert.equal(report.canRecommend, false);

  const lift = report.results.find((r) => r.feature === "lift_access");
  assert.equal(lift.status, "unknown");
  assert.ok(lift.flags.includes("unsubstantiated_claim"));
  assert.equal(lift.conflicts.length, 0);
  assert.equal(report.followupQuestions.length, 1);
});

test("stale failing record stays stale and flags stale_failing_measurement", () => {
  const bundle = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-old", measurement: 72, unit: "cm", inspectionDate: "2024-01-10" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });

  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF, maxAgeDays: 365 });
  assert.equal(report.overallVerdict, "needs_verification");
  assert.equal(report.canRecommend, false);

  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "stale");
  assert.ok(bath.flags.includes("stale_failing_measurement"));
});

test("fresh accepted audit supersedes older stale audit without false conflict", () => {
  const bundle = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-old", measurement: 72, unit: "cm", inspectionDate: "2024-06-01" }),
      makeRecord({ id: "bath-new", measurement: 86, unit: "cm", inspectionDate: "2026-10-15" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });

  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "pass");
  assert.equal(bath.supersededRecords.length, 1);
  assert.equal(bath.supersededRecords[0].id, "bath-old");
  assert.equal(report.canRecommend, true);
});

test("conflicting fresh measurements produce conflict and block recommendation", () => {
  const bundle = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-a", measurement: 76, unit: "cm", source: { name: "Audit A", type: "independent_audit" } }),
      makeRecord({ id: "bath-b", measurement: 84, unit: "cm", source: { name: "Staff Tape", type: "staff_measurement" } }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });

  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  assert.equal(report.overallVerdict, "needs_verification");
  assert.equal(report.canRecommend, false);
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "conflict");
});

test("self_declared_claim alone cannot produce pass", () => {
  const bundle = makePassingBundle({
    evidence: [
      makeRecord({
        id: "bath-self",
        measurement: 90,
        unit: "cm",
        source: { name: "Hotel Marketing", type: "self_declared_claim" },
      }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });

  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  assert.equal(report.canRecommend, false);
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "unknown");
  assert.ok(bath.flags.includes("unverified_source"));
});

test("invalid evidenceUrl and future inspectionDate never produce pass", () => {
  const badUrl = validateRecord(makeRecord({ evidenceUrl: "javascript:alert(1)" }), AS_OF);
  assert.equal(badUrl.ok, false);

  const bundle = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-future", measurement: 90, unit: "cm", inspectionDate: "2027-05-01" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  assert.equal(report.canRecommend, false);
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "stale");
  assert.ok(bath.flags.includes("future_inspection_date"));
});

test("unit conversion compares mm and inches against cm rule accurately", () => {
  const passMm = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-mm", measurement: 800, unit: "mm" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  assert.equal(verifyVenue(passMm, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF }).canRecommend, true);

  const failIn = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-in", measurement: 30, unit: "in" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  assert.equal(verifyVenue(failIn, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF }).overallVerdict, "not_recommended");
});

test("malformed bundle returns clean ok: false without throwing", () => {
  const result = verifyEvidencePayload({ venueId: "", evidence: "nope" });
  assert.equal(result.ok, false);
  assert.ok(result.reason.length > 0);
});

test("honest numeric disclosure does not trigger false claim_contradiction", () => {
  const bundle = makePassingBundle({
    claims: [
      {
        id: "claim-honest",
        feature: "bathroom_door_clear_width",
        statement: "Room 204 bathroom door is 74 cm wide.",
        claimedValue: 74,
        unit: "cm",
        sourceType: "marketing_copy",
      },
    ],
    evidence: [
      makeRecord({ id: "bath-74", measurement: 74, unit: "cm" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "fail");
  assert.equal(bath.conflicts.length, 0);
});

test("toCm rejects prototype keys, negative measurements fail validation, unknown operator never passes", () => {
  assert.equal(toCm(80, "toString"), null);
  assert.equal(validateRecord(makeRecord({ measurement: -10, unit: "cm" }), AS_OF).ok, false);

  const bundle = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-70", measurement: 70, unit: "cm" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  const badOpReqs = {
    asOfDate: AS_OF,
    rules: [
      { feature: "bathroom_door_clear_width", operator: "gte_typo", value: 80, unit: "cm", required: true },
    ],
  };
  const report = verifyVenue(bundle, badOpReqs);
  assert.equal(report.canRecommend, false);
  assert.equal(report.results[0].status, "unknown");
});

test("cross-origin evidenceUrl and mismatched record venueId are rejected when expectedOrigin is set", () => {
  const bundle = makePassingBundle({
    venueId: "hotel-b",
    evidence: [
      makeRecord({ id: "borrowed", venueId: "other-hotel", evidenceUrl: "https://evil.example/fake.svg" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  const report = verifyVenue(
    bundle,
    { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF },
    { expectedOrigin: "https://hotel.example" }
  );
  assert.equal(report.canRecommend, false);
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "unknown");
  assert.ok(bath.flags.includes("invalid_evidence"));
});

test("fresh pass surfaces warning flags for contradicting guest_report and future records", () => {
  const bundle = makePassingBundle({
    evidence: [
      makeRecord({ id: "bath-audit", measurement: 84, unit: "cm", inspectionDate: "2026-10-01" }),
      makeRecord({
        id: "bath-guest",
        measurement: 70,
        unit: "cm",
        inspectionDate: "2026-10-05",
        source: { name: "Guest", type: "guest_report" },
      }),
      makeRecord({
        id: "bath-future",
        measurement: 60,
        unit: "cm",
        inspectionDate: "2027-08-01",
      }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  const report = verifyVenue(bundle, { ...DEFAULT_REQUIREMENTS, asOfDate: AS_OF });
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "pass");
  assert.ok(bath.flags.includes("unverified_contradiction"));
  assert.ok(bath.flags.includes("has_future_records"));
});

test("formatMeasurement keeps two decimals near boundary instead of rounding 79.96 to 80", () => {
  assert.equal(formatMeasurement(79.96, "cm"), "79.96 cm");
  assert.equal(formatMeasurement(84, "cm"), "84 cm");
});

test("optional rule conflict produces readable overallReason without trailing blank", () => {
  const bundle = makePassingBundle({
    claims: [
      { id: "c-opt", feature: "entrance_door_clear_width", statement: "Wide entrance", claimedValue: 95, unit: "cm" },
    ],
    evidence: [
      makeRecord({ id: "ent-opt", feature: "entrance_door_clear_width", measurement: 75, unit: "cm" }),
      ...makePassingBundle().evidence,
    ],
  });
  const reqs = {
    ...DEFAULT_REQUIREMENTS,
    asOfDate: AS_OF,
    rules: [
      ...DEFAULT_REQUIREMENTS.rules,
      { feature: "entrance_door_clear_width", label: "Entrance door width", operator: "gte", value: 90, unit: "cm", required: false },
    ],
  };
  const report = verifyVenue(bundle, reqs);
  assert.equal(report.canRecommend, true);
  assert.equal(report.overallConflicts.length, 0);
});

test("formatRule says Yes/No cleanly instead of Required (Yes)", () => {
  assert.equal(formatRule({ operator: "eq", value: true, unit: "boolean" }), "Yes");
  assert.equal(formatRule({ operator: "eq", value: false, unit: "boolean" }), "No");
});

test("overall claim disclosing 84 cm is FAIL without CLAIM CONFLICT when requirement rises to 85 cm", () => {
  const bundle = makePassingBundle({
    claims: [
      {
        id: "claim-84-overall",
        feature: "overall_accessibility",
        statement: "Step-free rooms with wide 84 cm bathroom doors and operational elevator access.",
        claimedValue: true,
        sourceType: "marketing_copy",
      },
    ],
    evidence: [
      makeRecord({ id: "bath-84", measurement: 84, unit: "cm" }),
      ...makePassingBundle().evidence.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  });
  const reqs = {
    ...DEFAULT_REQUIREMENTS,
    asOfDate: AS_OF,
    rules: [
      { feature: "bathroom_door_clear_width", operator: "gte", value: 85, unit: "cm", required: true },
      ...DEFAULT_REQUIREMENTS.rules.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  };
  const report = verifyVenue(bundle, reqs);
  assert.equal(report.overallVerdict, "not_recommended");
  assert.equal(report.overallConflicts.length, 0);
  const bath = report.results.find((r) => r.feature === "bathroom_door_clear_width");
  assert.equal(bath.status, "fail");
  assert.equal(bath.conflicts.length, 0);
});

test("honest numeric claim of 84 cm does NOT conflict at 85 cm even when claim passes older threshold", () => {
  const bundle = makePassingBundle({
    claims: [
      {
        id: "claim-84",
        feature: "bathroom_door_clear_width",
        statement: "Suite 302 has an 84 cm clear bathroom door opening.",
        claimedValue: 84,
        unit: "cm",
        sourceType: "marketing_copy",
      },
    ],
  });
  const reqs = {
    ...DEFAULT_REQUIREMENTS,
    asOfDate: AS_OF,
    rules: [
      { feature: "bathroom_door_clear_width", operator: "gte", value: 85, unit: "cm", required: true },
      ...DEFAULT_REQUIREMENTS.rules.filter((r) => r.feature !== "bathroom_door_clear_width"),
    ],
  };
  const report = verifyVenue(bundle, reqs);
  assert.equal(report.overallVerdict, "not_recommended");
  assert.equal(report.overallConflicts.length, 0);
  assert.equal(report.results.find((r) => r.feature === "bathroom_door_clear_width").conflicts.length, 0);
});
