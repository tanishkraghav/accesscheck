import { getEvidenceBundle } from "./js/venue-data.js";

export function registerActions(actions) {
  actions.register({
    name: "get_accessibility_evidence",
    description:
      "Read Cedarline Suites' public accessibility marketing claims and dated, sourced AccessProof measurement records (sample demo data).",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => getEvidenceBundle(),
  });
}
