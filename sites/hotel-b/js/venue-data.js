// Sample demo venue data for Cedarline Suites (Hotel B — verified passing example).
// Uses import.meta.url so evidenceUrl values automatically match whatever origin
// serves this site (local loopback OR production HTTPS).

function getVenueOrigin() {
  return new URL("../", import.meta.url).origin;
}

export function getEvidenceBundle(baseOverride) {
  const base = (baseOverride || new URL("../", import.meta.url).href).replace(/\/$/, "");
  let origin = "http://[::1]:8082";
  try {
    origin = new URL(base).origin;
  } catch {
    origin = getVenueOrigin();
  }
  return {
    venueId: "hotel-b",
    venueName: "Cedarline Suites",
    origin,
    contactEmail: "accessibility@cedarline-sample.example",
    sampleData: true,
    notice: "SAMPLE DEMO DATA — Fictional hotel created to demonstrate a fully verified passing venue.",
    claims: [
      {
        id: "claim-cedarline-bath",
        feature: "bathroom_door_clear_width",
        statement: "Suite 302 has an 84 cm clear bathroom door opening.",
        claimedValue: 84,
        unit: "cm",
        sourceType: "marketing_copy",
        sourceUrl: `${base}/index.html#claims`,
      },
      {
        id: "claim-cedarline-entrance-lift",
        feature: "step_free_entrance",
        statement: "Step-free main Cedar Ave entrance and operational lift serving lobby and floors 2–5.",
        claimedValue: true,
        sourceType: "marketing_copy",
        sourceUrl: `${base}/index.html#claims`,
      },
    ],
    evidence: [
      {
        id: "cs-bath-302",
        venueId: "hotel-b",
        feature: "bathroom_door_clear_width",
        location: "Suite 302 (Step-Free Queen) — bathroom door clear opening",
        measurement: 84,
        unit: "cm",
        evidenceUrl: `${base}/evidence/bath-door-302.svg`,
        inspectionDate: "2026-10-03",
        source: {
          name: "Metro Access Guild (Sample)",
          type: "independent_audit",
          referenceId: "MAG-2026-1003-CS",
        },
        notes: "Measured clear opening at narrowest point between jamb and open pocket door edge.",
      },
      {
        id: "cs-entrance-main",
        venueId: "hotel-b",
        feature: "step_free_entrance",
        location: "Main Cedar Ave entrance — flush level threshold",
        measurement: true,
        unit: "boolean",
        evidenceUrl: `${base}/evidence/entrance-main.svg`,
        inspectionDate: "2026-10-03",
        source: {
          name: "Facilities Checklist (Sample)",
          type: "staff_measurement",
          referenceId: "FAC-2026-1003-E1",
        },
        notes: "Flush exterior-to-lobby transition with push-button automatic door.",
      },
      {
        id: "cs-lift-main",
        venueId: "hotel-b",
        feature: "lift_access",
        location: "Central passenger lift serving lobby and floors 2–5",
        measurement: true,
        unit: "boolean",
        evidenceUrl: `${base}/evidence/lift-main.svg`,
        inspectionDate: "2026-10-03",
        source: {
          name: "Metro Access Guild (Sample)",
          type: "independent_audit",
          referenceId: "MAG-2026-1003-L1",
        },
        notes: "Operational step-free lift with 92 cm clear door opening and 140 × 150 cm cab.",
      },
    ],
  };
}
