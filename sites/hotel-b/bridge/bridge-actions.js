import { getEvidenceBundle } from "../js/venue-data.js";

export function registerActions(actions) {
  actions.register({
    name: "get_accessibility_evidence",
    description:
      "Read Cedarline Suites' public accessibility marketing claims and dated, sourced AccessProof measurement records (sample demo data). Read-only.",
    effect: "read",
    availability: "bridge",
    // Public read-only sample data only; restrict callerOrigins to exact origins before serving non-public records.
    callerOrigins: ["*"],
    slyData: {
      reads: [],
      writes: ["cedarline_bundle"],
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
          cedarline_bundle: bundle,
        },
      };
    },
  });
}
