// Sample demo venue data for Harborcrest Inn (Hotel A).
// Uses import.meta.url so evidenceUrl values automatically match whatever origin
// serves this site (local loopback OR production HTTPS).

function getVenueOrigin() {
  return new URL("../", import.meta.url).origin;
}

export function getEvidenceBundle(baseOverride) {
  const base = (baseOverride || new URL("../", import.meta.url).href).replace(/\/$/, "");
  let origin = "http://localhost:8081";
  try {
    origin = new URL(base).origin;
  } catch {
    origin = getVenueOrigin();
  }
  return {
    venueId: "hotel-a",
    venueName: "Harborcrest Inn",
    origin,
    contactEmail: "accessibility@harborcrest-sample.example",
    sampleData: true,
    notice: "SAMPLE DEMO DATA — Fictional hotel created to test AccessProof verification.",
    claims: [
      {
        id: "claim-harborcrest-all",
        feature: "overall_accessibility",
        statement: "Fully wheelchair accessible guest rooms.",
        claimedValue: true,
        sourceType: "marketing_copy",
        sourceUrl: `${base}/index.html#claims`,
      },
    ],
    evidence: [
      {
        id: "hc-bath-204",
        venueId: "hotel-a",
        feature: "bathroom_door_clear_width",
        location: "Room 204 (Accessible King) — bathroom door clear opening",
        measurement: 74,
        unit: "cm",
        evidenceUrl: `${base}/evidence/bath-door-204.svg`,
        inspectionDate: "2026-09-14",
        source: {
          name: "Coastal Access Auditors (Sample)",
          type: "independent_audit",
          referenceId: "CAA-2026-0914-HC",
        },
        notes: "Measured clear opening between hinge stop and open door edge at 90 degrees. 6 cm narrower than 80 cm threshold.",
      },
      {
        id: "hc-entrance-main",
        venueId: "hotel-a",
        feature: "step_free_entrance",
        location: "Main Harbor St entrance — level threshold ramp",
        measurement: true,
        unit: "boolean",
        evidenceUrl: `${base}/evidence/entrance-main.svg`,
        inspectionDate: "2026-09-14",
        source: {
          name: "Facilities Checklist (Sample)",
          type: "staff_measurement",
          referenceId: "FAC-2026-0914-E1",
        },
        notes: "Zero-step entry with automatic sliding glass door.",
      },
      {
        id: "hc-lift-main",
        venueId: "hotel-a",
        feature: "lift_access",
        location: "Main lobby elevator serving floors 1–4",
        measurement: true,
        unit: "boolean",
        evidenceUrl: `${base}/evidence/lift-main.svg`,
        inspectionDate: "2026-09-14",
        source: {
          name: "Coastal Access Auditors (Sample)",
          type: "independent_audit",
          referenceId: "CAA-2026-0914-L1",
        },
        notes: "Working elevator connects lobby directly to floor 2 corridor.",
      },
    ],
  };
}
