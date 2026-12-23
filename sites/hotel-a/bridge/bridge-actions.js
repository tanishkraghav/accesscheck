import { getEvidenceBundle } from "../js/venue-data.js";

// Shared read-only bridge action loaded inside Hotel A's hidden iframe on its own origin.
// Returns public sample accessibility claims + AccessProof evidence records both in the
// tool result AND in sly_data so callers can verify verbatim data without LLM paraphrasing.
export function registerActions(actions) {
  actions.register({
    name: "get_accessibility_evidence",
    description:
      "Read Harborcrest Inn's public accessibility marketing claims and dated, sourced AccessProof measurement records (sample demo data). Read-only.",
    effect: "read",
    availability: "bridge",
    // Public read-only sample data only; restrict callerOrigins to exact origins before serving non-public records.
    callerOrigins: ["*"],
    slyData: {
      reads: [],
      writes: ["harborcrest_bundle"],
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => {
      const bundle = getEvidenceBundle();
      return {
        ...bundle,
        sly_data: {
          harborcrest_bundle: bundle,
        },
      };
    },
  });
}
