import { App } from "./js/app.js";

export function registerActions(actions) {
  actions.register({
    name: "get_site_state",
    description:
      "Read current visitor accessibility requirements (including reference date and max evidence age), known peer hotel origins, verified reports, approved inquiry receipts, and state version.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => App.page.siteState(),
  });

  actions.register({
    name: "update_requirements",
    description:
      "Propose a change to the visitor's accessibility requirements (minimum bathroom door clear width in cm, step-free entrance, lift access, max evidence age in days, or reference date). The browser ALWAYS asks the visitor to confirm the before/after change before applying it so the AI cannot silently turn a fail into a pass.",
    effect: "irreversible",
    availability: "local-only",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        minBathroomDoorCm: {
          type: "number",
          minimum: 30,
          maximum: 200,
          description: "Minimum required bathroom door clear opening in centimeters.",
        },
        requireStepFreeEntrance: {
          type: "boolean",
          description: "Whether a step-free entrance is required.",
        },
        requireLiftAccess: {
          type: "boolean",
          description: "Whether lift/elevator access is required.",
        },
        maxAgeDays: {
          type: "integer",
          minimum: 1,
          maximum: 3650,
          description: "Maximum age of an inspection date in days before it becomes stale.",
        },
        asOfDate: {
          type: "string",
          format: "date",
          description: "Reference date YYYY-MM-DD for staleness checks.",
        },
      },
    },
    execute: (args) => App.page.updateRequirements(args),
  });

  actions.register({
    name: "verify_venue_evidence",
    description:
      "Run the deterministic AccessProof checker on a hotel venue. Always pass venueId (for example 'hotel-a'). When the browser captured verbatim data directly from that hotel's peer bridge, this tool ignores AI-paraphrased numbers and verifies the unmodified hotel data.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        venueId: {
          type: "string",
          minLength: 1,
          maxLength: 80,
          description: "Venue identifier such as 'hotel-a'.",
        },
      },
      required: ["venueId"],
    },
    execute: (args) => App.page.verifyVenue(args),
  });

  actions.register({
    name: "send_followup_inquiry",
    description:
      "Record an approved follow-up accessibility verification question for a venue. The browser asks the visitor to confirm the recipient and exact message before recording the receipt.",
    effect: "irreversible",
    availability: "local-only",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["venueId", "recipient", "question", "expectedVersion"],
      properties: {
        venueId: {
          type: "string",
          minLength: 1,
          maxLength: 80,
          description: "Venue identifier (for example 'hotel-a').",
        },
        recipient: {
          type: "string",
          format: "email",
          description: "Recipient email address for the venue accessibility desk.",
        },
        question: {
          type: "string",
          minLength: 10,
          maxLength: 2000,
          description: "Exact follow-up question to send for verification.",
        },
        expectedVersion: {
          type: "integer",
          minimum: 1,
          description: "Current state version from website_get_site_state.",
        },
      },
    },
    execute: (args) => App.page.sendFollowupInquiry(args),
  });
}
