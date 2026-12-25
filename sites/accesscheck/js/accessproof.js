/**
 * AccessProof v0.1 — Single-file, zero-dependency deterministic accessibility
 * evidence checker (inspired by Everything Claude Code's reusable validation
 * patterns).
 *
 * Works identically in browsers and Node.js (ESM).
 *
 * Core safety invariant:
 *   Missing, stale, unverified, malformed, or conflicting evidence MUST NEVER
 *   produce a `pass` status or `recommended` aggregate verdict.
 */

export const ACCESSPROOF_VERSION = "0.1.0";

export const DEFAULT_MAX_AGE_DAYS = 365;
export const NUMERIC_TOLERANCE_CM = 1.0;

export const VALID_SOURCE_TYPES = Object.freeze([
  "independent_audit",
  "staff_measurement",
  "self_declared_claim",
  "guest_report",
]);

export const DEFAULT_ACCEPTED_SOURCES = Object.freeze([
  "independent_audit",
  "staff_measurement",
]);

export const UNIT_TO_CM = Object.freeze({
  cm: 1,
  mm: 0.1,
  in: 2.54,
});

export const FEATURE_LABELS = Object.freeze({
  bathroom_door_clear_width: "Bathroom door clear width",
  entrance_door_clear_width: "Entrance door clear width",
  step_free_entrance: "Step-free entrance",
  lift_access: "Lift / elevator access",
  overall_accessibility: "Overall accessibility",
});

export const DEFAULT_REQUIREMENTS = Object.freeze({
  maxAgeDays: DEFAULT_MAX_AGE_DAYS,
  acceptedSources: [...DEFAULT_ACCEPTED_SOURCES],
  rules: Object.freeze([
    Object.freeze({
      feature: "bathroom_door_clear_width",
      label: "Bathroom door clear width",
      operator: "gte",
      value: 80,
      unit: "cm",
      required: true,
    }),
    Object.freeze({
      feature: "step_free_entrance",
      label: "Step-free entrance",
      operator: "eq",
      value: true,
      unit: "boolean",
      required: true,
    }),
    Object.freeze({
      feature: "lift_access",
      label: "Lift / elevator access",
      operator: "eq",
      value: true,
      unit: "boolean",
      required: true,
    }),
  ]),
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export function todayUtcIso() {
  return new Date().toISOString().slice(0, 10);
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function parseIsoDate(dateStr) {
  if (typeof dateStr !== "string" || !ISO_DATE_RE.test(dateStr)) return null;
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  const roundTrip = new Date(ms).toISOString().slice(0, 10);
  return roundTrip === dateStr ? ms : null;
}

export function isValidEvidenceUrl(url, expectedOrigin = null) {
  if (typeof url !== "string" || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (expectedOrigin && parsed.origin !== expectedOrigin) return false;
    return true;
  } catch {
    return false;
  }
}

export function toCm(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (typeof unit !== "string" || !Object.hasOwn(UNIT_TO_CM, unit)) return null;
  return Math.round(value * UNIT_TO_CM[unit] * 1000) / 1000;
}

export function formatMeasurement(value, unit) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number" && Number.isFinite(value)) {
    const oneDec = Math.round(value * 10) / 10;
    const text = Math.abs(oneDec - value) > 0.001 ? String(Math.round(value * 100) / 100) : String(oneDec);
    return unit && unit !== "boolean" ? `${text} ${unit}` : text;
  }
  return "Unknown";
}

export function formatRule(rule) {
  if (rule.operator === "gte") return `>= ${formatMeasurement(rule.value, rule.unit)}`;
  if (rule.operator === "lte") return `<= ${formatMeasurement(rule.value, rule.unit)}`;
  if (rule.operator === "eq") {
    return typeof rule.value === "boolean"
      ? (rule.value ? "Yes" : "No")
      : `${rule.value}${rule.unit ? ` ${rule.unit}` : ""}`;
  }
  if (rule.operator === "exists") return "Evidence required";
  return `Unsupported operator "${String(rule.operator)}"`;
}

function evaluateRecordAgainstRule(record, rule) {
  if (rule.operator === "exists") {
    return { comparable: true, passes: true, numericCm: null };
  }
  if (rule.operator === "eq") {
    if (typeof rule.value === "boolean") {
      if (typeof record.measurement !== "boolean") return { comparable: false, passes: false, numericCm: null };
      return { comparable: true, passes: record.measurement === rule.value, numericCm: null };
    }
    const targetCm = toCm(rule.value, rule.unit);
    const actualCm = toCm(record.measurement, record.unit);
    if (targetCm !== null && actualCm !== null) {
      return { comparable: true, passes: Math.abs(actualCm - targetCm) <= 0.01, numericCm: actualCm };
    }
    return { comparable: record.measurement === rule.value, passes: record.measurement === rule.value, numericCm: null };
  }
  if (rule.operator === "gte" || rule.operator === "lte") {
    const targetCm = toCm(rule.value, rule.unit);
    const actualCm = toCm(record.measurement, record.unit);
    if (targetCm === null || actualCm === null) {
      return { comparable: false, passes: false, numericCm: null };
    }
    const passes = rule.operator === "gte" ? actualCm >= targetCm : actualCm <= targetCm;
    return { comparable: true, passes, numericCm: actualCm };
  }
  return { comparable: false, passes: false, numericCm: null, unsupportedOperator: true };
}

/**
 * Validate a single AccessProof evidence record.
 * Returns { ok, errors, ageDays, dateStatus }.
 */
export function validateRecord(record, asOfDate = todayUtcIso(), maxAgeDays = DEFAULT_MAX_AGE_DAYS, options = {}) {
  const errors = [];
  const expectedVenueId = options.expectedVenueId || null;
  const expectedOrigin = options.expectedOrigin || null;

  if (!isPlainObject(record)) {
    return { ok: false, errors: ["Record must be an object."], ageDays: null, dateStatus: "invalid" };
  }
  if (typeof record.id !== "string" || !record.id.trim()) errors.push("Missing record id.");
  if (typeof record.feature !== "string" || !record.feature.trim()) errors.push("Missing feature.");
  if (typeof record.location !== "string" || !record.location.trim()) errors.push("Missing exact location.");
  if (expectedVenueId && record.venueId && record.venueId !== expectedVenueId) {
    errors.push(`Record venueId "${record.venueId}" does not match bundle venueId "${expectedVenueId}".`);
  }

  const validMeasurement =
    (typeof record.measurement === "number" && Number.isFinite(record.measurement)) ||
    typeof record.measurement === "boolean";
  if (!validMeasurement) errors.push("Measurement must be a finite number or boolean.");

  if (typeof record.unit !== "string" || (record.unit !== "boolean" && !Object.hasOwn(UNIT_TO_CM, record.unit))) {
    errors.push(`Unsupported unit "${String(record.unit)}". Expected one of: cm, mm, in, boolean.`);
  } else if (typeof record.measurement === "boolean" && record.unit !== "boolean") {
    errors.push('Boolean measurement must use unit "boolean".');
  } else if (typeof record.measurement === "number" && record.unit === "boolean") {
    errors.push('Numeric measurement cannot use unit "boolean".');
  } else if (typeof record.measurement === "number" && record.measurement < 0) {
    errors.push("Physical measurements cannot be negative.");
  }

  if (!isValidEvidenceUrl(record.evidenceUrl, expectedOrigin)) {
    errors.push(
      expectedOrigin
        ? `evidenceUrl must be an http/https URL on ${expectedOrigin}.`
        : "Missing or invalid evidenceUrl (must be http or https)."
    );
  }

  if (!isPlainObject(record.source)) {
    errors.push("Missing source object.");
  } else {
    if (typeof record.source.name !== "string" || !record.source.name.trim()) {
      errors.push("Missing source.name.");
    }
    if (!VALID_SOURCE_TYPES.includes(record.source.type)) {
      errors.push(`Invalid source.type "${String(record.source.type)}".`);
    }
  }

  const asOfMs = parseIsoDate(asOfDate);
  const inspectedMs = parseIsoDate(record.inspectionDate);
  let ageDays = null;
  let dateStatus = "invalid";
  if (asOfMs === null) {
    errors.push(`Invalid asOfDate "${String(asOfDate)}". Expected YYYY-MM-DD.`);
  } else if (inspectedMs === null) {
    errors.push(`Invalid inspectionDate "${String(record.inspectionDate)}". Expected YYYY-MM-DD.`);
  } else {
    ageDays = Math.floor((asOfMs - inspectedMs) / MS_PER_DAY);
    // Allow 1-day negative skew for timezone differences between inspector & UTC.
    if (ageDays < -1) {
      dateStatus = "future";
      errors.push(`inspectionDate "${record.inspectionDate}" is in the future relative to ${asOfDate}.`);
    } else if (ageDays > maxAgeDays) {
      dateStatus = "stale";
    } else {
      dateStatus = "fresh";
    }
  }

  return { ok: errors.length === 0, errors, ageDays, dateStatus };
}

/**
 * Validate a complete venue AccessProof bundle.
 */
export function validateBundle(bundle, asOfDate = todayUtcIso(), maxAgeDays = DEFAULT_MAX_AGE_DAYS, options = {}) {
  const errors = [];
  if (!isPlainObject(bundle)) {
    return { ok: false, errors: ["Venue bundle must be an object."], recordIssues: [] };
  }
  if (typeof bundle.venueId !== "string" || !bundle.venueId.trim()) errors.push("Missing venueId.");
  if (typeof bundle.venueName !== "string" || !bundle.venueName.trim()) errors.push("Missing venueName.");
  if (!Array.isArray(bundle.evidence)) errors.push("evidence must be an array.");
  if (bundle.claims !== undefined && !Array.isArray(bundle.claims)) errors.push("claims must be an array.");

  const recordIssues = [];
  if (Array.isArray(bundle.evidence)) {
    for (let i = 0; i < bundle.evidence.length; i += 1) {
      const check = validateRecord(bundle.evidence[i], asOfDate, maxAgeDays, {
        expectedVenueId: bundle.venueId,
        expectedOrigin: options.expectedOrigin || null,
      });
      if (!check.ok) {
        recordIssues.push({ index: i, id: bundle.evidence[i]?.id || null, errors: check.errors });
      }
    }
  }
  return { ok: errors.length === 0, errors, recordIssues };
}

function statementDisclosesMeasurement(statement, rule, failedRecord) {
  if (typeof statement !== "string" || !statement.trim() || !failedRecord) return false;
  const actualCm = toCm(failedRecord.measurement, failedRecord.unit);
  if (actualCm === null) return false;
  // Look for explicit numeric dimensions in the claim statement (e.g. "84 cm", "840 mm", "33 in").
  const matches = statement.matchAll(/(\d+(?:\.\d+)?)\s*(cm|mm|in)\b/gi);
  for (const m of matches) {
    const claimedCm = toCm(Number(m[1]), m[2].toLowerCase());
    if (claimedCm !== null && Math.abs(claimedCm - actualCm) <= NUMERIC_TOLERANCE_CM) {
      return true;
    }
  }
  return false;
}

function claimContradictsFailure(claim, rule, failedRecord) {
  if (!isPlainObject(claim)) return false;
  if (claim.feature === "overall_accessibility") {
    if (claim.claimedValue === false) return false;
    // Defense in depth: if an overall statement honestly discloses the measured width
    // (e.g. "wide 84 cm bathroom doors" when evidence confirms 84 cm), failing a higher
    // visitor threshold (e.g. 85 cm) is a FAIL, NOT a claim conflict.
    if (statementDisclosesMeasurement(claim.statement, rule, failedRecord)) return false;
    return true;
  }
  if (claim.feature !== rule.feature) return false;
  if (claim.claimedValue === undefined) return true;
  if (typeof claim.claimedValue === "boolean") {
    return typeof rule.value === "boolean" ? claim.claimedValue === rule.value : claim.claimedValue === true;
  }
  if (typeof claim.claimedValue === "number") {
    const claimUnit = claim.unit || rule.unit;
    const claimCm = toCm(claim.claimedValue, claimUnit);
    const ruleCm = toCm(rule.value, rule.unit);
    const actualCm = toCm(failedRecord?.measurement, failedRecord?.unit);
    // An honest numeric claim that agrees with the verified measurement never conflicts,
    // even when the visitor's required threshold is stricter (e.g. 84 cm vs >= 85 cm).
    if (claimCm !== null && actualCm !== null) {
      if (Math.abs(claimCm - actualCm) <= NUMERIC_TOLERANCE_CM) return false;
      return true;
    }
    if (claimCm !== null && ruleCm !== null) {
      return rule.operator === "gte" ? claimCm >= ruleCm : rule.operator === "lte" ? claimCm <= ruleCm : false;
    }
    return false;
  }
  return false;
}

function claimCoversFeature(claim, feature) {
  return isPlainObject(claim) && claim.feature === feature;
}

function claimText(claim) {
  if (!isPlainObject(claim)) return "";
  return claim.statement || claim.feature || String(claim.claimedValue ?? "");
}

function buildFollowupQuestion(venueName, result) {
  const label = result.label || FEATURE_LABELS[result.feature] || result.feature;
  const reqText = result.requiredSummary;
  const requirementPhrase = reqText === "Yes"
    ? "is available and verified"
    : reqText === "No"
      ? "is not present"
      : `meets ${reqText}`;
  const neededPhrase = reqText === "Yes"
    ? "verified yes needed"
    : reqText === "No"
      ? "verified no needed"
      : `${reqText} needed`;

  if (result.status === "fail") {
    const location = result.selectedRecord?.location || label;
    const measured = result.measuredSummary;
    const conflictNote = result.conflicts.length
      ? ` Your listing states "${result.conflicts[0].claimStatement || "accessible"}", which conflicts with the ${measured} measurement.`
      : "";
    return {
      feature: result.feature,
      label,
      status: result.status,
      question: `For ${venueName}: do you have any room where ${label.toLowerCase()} ${requirementPhrase}? Current evidence for ${location} shows ${measured}.${conflictNote} Please share a dated measurement and photo or audit link if an alternative room meets this requirement.`,
    };
  }

  if (result.status === "conflict") {
    return {
      feature: result.feature,
      label,
      status: result.status,
      question: `For ${venueName}: current evidence records for ${label.toLowerCase()} disagree (${result.reason}). Please confirm the exact current measurement (${neededPhrase}) with a dated photo or independent audit link.`,
    };
  }

  if (result.status === "stale") {
    const lastDate = result.selectedRecord?.inspectionDate || "unknown date";
    return {
      feature: result.feature,
      label,
      status: result.status,
      question: `For ${venueName}: the last inspection record for ${label.toLowerCase()} is dated ${lastDate}, which is too old to verify. Please share a current measurement (${neededPhrase}) with a recent inspection date and evidence link.`,
    };
  }

  return {
    feature: result.feature,
    label,
    status: result.status,
    question: `For ${venueName}: we could not find verified evidence for ${label.toLowerCase()} (${neededPhrase}). Can you confirm whether it is available, working step-free, and share a dated photo or audit link?`,
  };
}

function normalizeRequirements(input) {
  const raw = isPlainObject(input) ? input : {};
  const asOfDate = parseIsoDate(raw.asOfDate) !== null ? raw.asOfDate : todayUtcIso();
  const maxAgeDays =
    typeof raw.maxAgeDays === "number" && Number.isFinite(raw.maxAgeDays) && raw.maxAgeDays >= 1
      ? Math.floor(raw.maxAgeDays)
      : DEFAULT_MAX_AGE_DAYS;
  const acceptedSources =
    Array.isArray(raw.acceptedSources) && raw.acceptedSources.length
      ? raw.acceptedSources.filter((s) => VALID_SOURCE_TYPES.includes(s))
      : [...DEFAULT_ACCEPTED_SOURCES];
  const rules = Array.isArray(raw.rules) && raw.rules.length ? raw.rules : DEFAULT_REQUIREMENTS.rules;
  return {
    asOfDate,
    maxAgeDays,
    acceptedSources: acceptedSources.length ? acceptedSources : [...DEFAULT_ACCEPTED_SOURCES],
    rules,
  };
}

/**
 * Evaluate a venue's AccessProof bundle deterministically against visitor requirements.
 * options.expectedOrigin enforces that evidenceUrl records match the peer's origin.
 */
export function verifyVenue(bundle, requirementsInput = DEFAULT_REQUIREMENTS, options = {}) {
  const reqs = normalizeRequirements(requirementsInput);
  const expectedOrigin = options.expectedOrigin || null;
  const bundleCheck = validateBundle(bundle, reqs.asOfDate, reqs.maxAgeDays, { expectedOrigin });
  if (!bundleCheck.ok) {
    return {
      ok: false,
      reason: bundleCheck.errors.join(" "),
      errors: bundleCheck.errors,
    };
  }

  const claims = Array.isArray(bundle.claims) ? bundle.claims.filter(isPlainObject) : [];
  const allEvidence = bundle.evidence;
  const overallConflicts = [];
  const results = [];

  for (const rule of reqs.rules) {
    const label = rule.label || FEATURE_LABELS[rule.feature] || rule.feature;
    const required = rule.required !== false;
    const requiredSummary = formatRule(rule);
    const featureRecords = allEvidence.filter((r) => isPlainObject(r) && r.feature === rule.feature);

    const freshAccepted = [];
    const staleAccepted = [];
    const unverifiedSource = [];
    const invalidRecords = [];

    for (const rec of featureRecords) {
      const check = validateRecord(rec, reqs.asOfDate, reqs.maxAgeDays, {
        expectedVenueId: bundle.venueId,
        expectedOrigin,
      });
      if (!check.ok) {
        invalidRecords.push({ record: rec, errors: check.errors, dateStatus: check.dateStatus, ageDays: check.ageDays });
        continue;
      }
      const evaluation = evaluateRecordAgainstRule(rec, rule);
      if (!evaluation.comparable) {
        invalidRecords.push({
          record: rec,
          errors: [
            evaluation.unsupportedOperator
              ? `Unsupported rule operator "${String(rule.operator)}".`
              : `Unit/type "${rec.unit}" is incompatible with requirement "${requiredSummary}".`,
          ],
          dateStatus: check.dateStatus,
          ageDays: check.ageDays,
        });
        continue;
      }
      const enriched = { record: rec, ageDays: check.ageDays, dateStatus: check.dateStatus, ...evaluation };
      const isAccepted = reqs.acceptedSources.includes(rec.source.type);
      if (!isAccepted) {
        unverifiedSource.push(enriched);
      } else if (check.dateStatus === "fresh") {
        freshAccepted.push(enriched);
      } else {
        staleAccepted.push(enriched);
      }
    }

    let status = "unknown";
    let selectedRecord = null;
    let measuredSummary = "No verified evidence";
    let reason = `No verified evidence record found for ${label.toLowerCase()}.`;
    const conflicts = [];
    const flags = [];
    const supersededRecords = [];

    if (freshAccepted.length > 0) {
      for (const s of staleAccepted) supersededRecords.push(s.record);

      const passStates = new Set(freshAccepted.map((e) => e.passes));
      let numericSpreadCm = 0;
      const numericVals = freshAccepted.map((e) => e.numericCm).filter((v) => v !== null);
      if (numericVals.length > 1) {
        numericSpreadCm = Math.max(...numericVals) - Math.min(...numericVals);
      }

      if (passStates.size > 1 || numericSpreadCm > NUMERIC_TOLERANCE_CM) {
        status = "conflict";
        selectedRecord = freshAccepted[0].record;
        const summaryParts = freshAccepted.map(
          (e) => `${formatMeasurement(e.record.measurement, e.record.unit)} (${e.record.source.name}, ${e.record.inspectionDate})`
        );
        measuredSummary = summaryParts.join(" vs. ");
        reason = `Conflicting fresh evidence records: ${measuredSummary}.`;
        conflicts.push({
          type: "measurement_disagreement",
          summary: reason,
          recordIds: freshAccepted.map((e) => e.record.id),
        });
      } else {
        let chosen = freshAccepted[0];
        if (numericVals.length > 1) {
          chosen = freshAccepted.reduce((best, cur) => {
            if (cur.numericCm === null || best.numericCm === null) return best;
            if (rule.operator === "gte") return cur.numericCm < best.numericCm ? cur : best;
            if (rule.operator === "lte") return cur.numericCm > best.numericCm ? cur : best;
            return best;
          }, freshAccepted[0]);
        }
        selectedRecord = chosen.record;
        measuredSummary = formatMeasurement(chosen.record.measurement, chosen.record.unit);
        if (chosen.passes) {
          status = "pass";
          reason = `Verified ${measuredSummary} meets ${requiredSummary} (${chosen.record.source.name}, ${chosen.record.inspectionDate}).`;
        } else {
          status = "fail";
          reason = `Verified ${measuredSummary} fails ${requiredSummary} (${chosen.record.source.name}, ${chosen.record.inspectionDate}).`;
          for (const claim of claims) {
            if (claimContradictsFailure(claim, rule, chosen.record)) {
              const statement = claimText(claim);
              const conflict = {
                type: "claim_contradiction",
                claimId: claim.id || null,
                claimFeature: claim.feature,
                claimStatement: statement,
                recordIds: [chosen.record.id],
                summary: `Venue claims "${statement}", but verified measurement is ${measuredSummary} (${requiredSummary} required).`,
              };
              conflicts.push(conflict);
              if (required) {
                overallConflicts.push({ feature: rule.feature, label, ...conflict });
              }
            }
          }
        }
      }

      // Surface secondary warnings even when a fresh accepted record exists.
      if (status === "pass" && unverifiedSource.some((u) => !u.passes)) {
        flags.push("unverified_contradiction");
      }
      if (invalidRecords.some((r) => r.dateStatus === "future")) {
        flags.push("has_future_records");
      } else if (invalidRecords.length > 0) {
        flags.push("has_invalid_records");
      }
    } else if (staleAccepted.length > 0) {
      status = "stale";
      staleAccepted.sort((a, b) => a.ageDays - b.ageDays);
      const newest = staleAccepted[0];
      selectedRecord = newest.record;
      measuredSummary = `${formatMeasurement(newest.record.measurement, newest.record.unit)} (stale: ${newest.record.inspectionDate})`;
      reason = `Most recent evidence is ${newest.ageDays} days old (limit: ${reqs.maxAgeDays} days). Re-verification required.`;
      if (!newest.passes) flags.push("stale_failing_measurement");
    } else if (invalidRecords.some((r) => r.dateStatus === "future")) {
      status = "stale";
      const bad = invalidRecords.find((r) => r.dateStatus === "future");
      selectedRecord = bad.record;
      measuredSummary = `${formatMeasurement(bad.record.measurement, bad.record.unit)} (future date)`;
      reason = bad.errors.join(" ");
      flags.push("future_inspection_date");
    } else if (unverifiedSource.length > 0) {
      status = "unknown";
      unverifiedSource.sort((a, b) => (a.ageDays ?? Infinity) - (b.ageDays ?? Infinity));
      selectedRecord = unverifiedSource[0].record;
      measuredSummary = `${formatMeasurement(selectedRecord.measurement, selectedRecord.unit)} (unverified source)`;
      reason = `Only unaccepted source type "${selectedRecord.source.type}" found. Accepted: ${reqs.acceptedSources.join(", ")}.`;
      flags.push("unverified_source");
    } else if (invalidRecords.length > 0) {
      status = "unknown";
      flags.push("invalid_evidence");
      reason = `Evidence record failed validation: ${invalidRecords[0].errors.join(" ")}`;
    } else {
      status = "unknown";
      flags.push("missing_evidence");
    }

    if (status === "unknown" && claims.some((c) => claimCoversFeature(c, rule.feature))) {
      flags.push("unsubstantiated_claim");
    }

    results.push({
      feature: rule.feature,
      label,
      required,
      requiredSummary,
      status,
      measuredSummary,
      reason,
      selectedRecord,
      allRecords: featureRecords,
      supersededRecords,
      conflicts,
      flags,
    });
  }

  const requiredResults = results.filter((r) => r.required);
  let overallVerdict = "recommended";
  let overallReason = "All required checks have fresh, non-conflicting, sourced evidence meeting your requirements.";

  if (requiredResults.some((r) => r.status === "fail")) {
    overallVerdict = "not_recommended";
    const failed = requiredResults.filter((r) => r.status === "fail").map((r) => r.label);
    overallReason = `Fails required accessibility check: ${failed.join(", ")}.`;
  } else if (
    requiredResults.some((r) => r.status === "conflict" || r.status === "stale" || r.status === "unknown") ||
    overallConflicts.length > 0
  ) {
    overallVerdict = "needs_verification";
    const pending = requiredResults.filter((r) => r.status !== "pass").map((r) => `${r.label} (${r.status})`);
    const conflictLabels = overallConflicts.map((c) => `${c.label || c.feature} (conflict)`);
    const reasons = [...new Set([...pending, ...conflictLabels])];
    overallReason = `Cannot give an unqualified recommendation until verified: ${reasons.join(", ")}.`;
  }

  const followupQuestions = requiredResults
    .filter((r) => r.status !== "pass")
    .map((r) => buildFollowupQuestion(bundle.venueName, r));

  return {
    ok: true,
    version: ACCESSPROOF_VERSION,
    venueId: bundle.venueId,
    venueName: bundle.venueName,
    origin: expectedOrigin || bundle.origin || null,
    contactEmail: bundle.contactEmail || null,
    sampleData: bundle.sampleData === true,
    asOfDate: reqs.asOfDate,
    maxAgeDays: reqs.maxAgeDays,
    acceptedSources: reqs.acceptedSources,
    claims,
    overallVerdict,
    canRecommend: overallVerdict === "recommended",
    overallReason,
    overallConflicts,
    results,
    followupQuestions,
    recordIssues: bundleCheck.recordIssues,
  };
}

/**
 * Convenience wrapper for site actions that must return { ok: false, reason } instead of throwing.
 */
export function verifyEvidencePayload(bundle, requirementsInput = DEFAULT_REQUIREMENTS, options = {}) {
  try {
    return verifyVenue(bundle, requirementsInput, options);
  } catch (error) {
    return {
      ok: false,
      reason: String(error?.message || error),
    };
  }
}
