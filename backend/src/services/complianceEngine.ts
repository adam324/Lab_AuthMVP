import { ComplianceFlag, ComplianceResult, OverallStatus } from "../sharedTypes";
import { ValidatedExtractedData } from "./extractionSchema";

// ─── Threshold Constants (2 CFR 200 as of Oct 2025) ──────────────────────────

const MICRO_PURCHASE_THRESHOLD    =  15_000;   // 2 CFR 200.320(a)(1) — Oct 2025 update
const CAPITAL_EQUIPMENT_THRESHOLD =  10_000;   // 2 CFR 200.313 — Oct 2024 update
const NIH_PRIOR_APPROVAL_THRESHOLD =  25_000;  // NIH GPS 8.1.2.5
const FORMAL_RFP_THRESHOLD        = 500_000;   // 2 CFR 200.320(a)(2) SAT — Oct 2024 update

// ─── Rule Implementations ─────────────────────────────────────────────────────

/**
 * Rule 1 — Micro-Purchase
 * Purchases below $15,000 require no competitive quotes.
 * Purely informational; no block.
 */
function ruleMicroPurchase(data: ValidatedExtractedData): ComplianceFlag | null {
  if (data.total_amount === null) return null;
  if (data.total_amount < MICRO_PURCHASE_THRESHOLD) {
    return {
      rule: "micro_purchase",
      severity: "info",
      message: `Amount $${data.total_amount.toLocaleString()} is below the $${MICRO_PURCHASE_THRESHOLD.toLocaleString()} Micro-Purchase Threshold. No competitive quotes required.`,
      citation: "2 CFR 200.320(a)(1)",
    };
  }
  return null;
}

/**
 * Rule 2 — Capital Equipment Classification
 * Items ≥ $10,000 must be tracked as capital equipment with a property record.
 */
function ruleCapitalEquipment(data: ValidatedExtractedData): ComplianceFlag | null {
  if (data.total_amount === null) return null;
  if (data.total_amount >= CAPITAL_EQUIPMENT_THRESHOLD) {
    return {
      rule: "capital_equipment",
      severity: "warn",
      message: `Amount $${data.total_amount.toLocaleString()} meets or exceeds the $${CAPITAL_EQUIPMENT_THRESHOLD.toLocaleString()} capital equipment threshold. A property record is required.`,
      citation: "2 CFR 200.313",
    };
  }
  return null;
}

/**
 * Rule 3 — Quote Requirement
 * Purchases between $15,000 and $500,000 require 3+ competitive vendor quotes
 * or a sole-source justification.
 */
function ruleQuoteRequirement(data: ValidatedExtractedData): ComplianceFlag | null {
  if (data.total_amount === null) return null;
  if (
    data.total_amount >= MICRO_PURCHASE_THRESHOLD &&
    data.total_amount < FORMAL_RFP_THRESHOLD
  ) {
    const hasSoleSource = data.document_types_found.includes("sole_source_justification");
    if (hasSoleSource) {
      return {
        rule: "quote_requirement",
        severity: "warn",
        message: `Sole-source justification provided in lieu of 3 competitive quotes. Approver must verify justification adequacy.`,
        citation: "2 CFR 200.320(a)(2)",
      };
    }
    if (data.vendor_count < 3) {
      return {
        rule: "quote_requirement",
        severity: "block",
        message: `Only ${data.vendor_count} vendor quote(s) detected. A minimum of 3 competitive quotes is required for purchases between $${MICRO_PURCHASE_THRESHOLD.toLocaleString()} and $${FORMAL_RFP_THRESHOLD.toLocaleString()}, or a sole-source justification must be provided.`,
        citation: "2 CFR 200.320(a)(2)",
      };
    }
  }
  return null;
}

/**
 * Rule 4 — NIH Prior Approval
 * Equipment ≥ $25,000 that is NOT in the original approved grant budget
 * requires NIH prior approval before the purchase can proceed.
 */
function ruleNihPriorApproval(data: ValidatedExtractedData): ComplianceFlag | null {
  if (data.total_amount === null) return null;
  if (
    data.total_amount >= NIH_PRIOR_APPROVAL_THRESHOLD &&
    !data.in_original_budget
  ) {
    return {
      rule: "nih_prior_approval",
      severity: "block",
      message: `Amount $${data.total_amount.toLocaleString()} exceeds $${NIH_PRIOR_APPROVAL_THRESHOLD.toLocaleString()} and the requestor has indicated this equipment is not in the original approved budget. NIH prior approval is required before this purchase can proceed.`,
      citation: "NIH GPS 8.1.2.5",
    };
  }
  return null;
}

/**
 * Rule 5 — Formal RFP Requirement
 * Purchases ≥ $500,000 require a formal Request for Proposals (RFP)
 * with public advertisement.
 */
function ruleFormalRfp(data: ValidatedExtractedData): ComplianceFlag | null {
  if (data.total_amount === null) return null;
  if (data.total_amount >= FORMAL_RFP_THRESHOLD) {
    return {
      rule: "formal_rfp",
      severity: "block",
      message: `Amount $${data.total_amount.toLocaleString()} meets or exceeds the $${FORMAL_RFP_THRESHOLD.toLocaleString()} Simplified Acquisition Threshold. A formal RFP with public advertisement is required.`,
      citation: "2 CFR 200.320(a)(2)",
    };
  }
  return null;
}

/**
 * Rule 6 — Export Control (ITAR/EAR)
 * If the requestor has self-attested that the equipment has ITAR/EAR
 * restrictions, route to the compliance officer. Does not auto-block.
 */
function ruleExportControl(data: ValidatedExtractedData): ComplianceFlag | null {
  if (data.itar_ear_flagged) {
    return {
      rule: "export_control",
      severity: "block",
      message: `Requestor has indicated this equipment may be subject to ITAR or EAR export control restrictions. This submission must be reviewed by the Compliance Officer before proceeding.`,
      citation: "22 CFR 120-130 (ITAR); 15 CFR 730-774 (EAR)",
    };
  }
  return null;
}

/**
 * Rule 7 — Budget Period Validity
 * Warns if the estimated delivery date falls after the grant end date.
 */
function ruleBudgetPeriodValidity(data: ValidatedExtractedData): ComplianceFlag | null {
  if (!data.delivery_estimate || !data.grant_end_date) return null;

  const delivery = new Date(data.delivery_estimate);
  const grantEnd = new Date(data.grant_end_date);

  if (isNaN(delivery.getTime()) || isNaN(grantEnd.getTime())) return null;

  if (delivery > grantEnd) {
    return {
      rule: "budget_period_validity",
      severity: "warn",
      message: `Estimated delivery date (${data.delivery_estimate}) falls after the grant end date (${data.grant_end_date}). Equipment may not be deliverable within the active budget period.`,
      citation: "2 CFR 200.309",
    };
  }
  return null;
}

// ─── Orchestrator ─────────────────────────────────────────────────────────────

/**
 * Runs all seven compliance rules against the extracted data and returns
 * the overall status and a list of triggered flags.
 *
 * Status resolution:
 *  - Any "block" flag with rule "export_control"  → COMPLIANCE_REVIEW
 *  - Any other "block" flag                        → BLOCKED
 *  - Any "warn" flag, no blocks                    → WARN
 *  - No flags triggered                            → CLEAR
 */
export function runComplianceRules(data: ValidatedExtractedData): ComplianceResult {
  const rules = [
    ruleMicroPurchase,
    ruleCapitalEquipment,
    ruleQuoteRequirement,
    ruleNihPriorApproval,
    ruleFormalRfp,
    ruleExportControl,
    ruleBudgetPeriodValidity,
  ];

  const flags: ComplianceFlag[] = [];
  for (const rule of rules) {
    const flag = rule(data);
    if (flag) flags.push(flag);
  }

  let overall_status: OverallStatus = "CLEAR";

  const hasExportControlBlock = flags.some(
    (f) => f.rule === "export_control" && f.severity === "block"
  );
  const hasOtherBlock = flags.some(
    (f) => f.severity === "block" && f.rule !== "export_control"
  );
  const hasWarn = flags.some((f) => f.severity === "warn");

  if (hasExportControlBlock) {
    overall_status = "COMPLIANCE_REVIEW";
  } else if (hasOtherBlock) {
    overall_status = "BLOCKED";
  } else if (hasWarn) {
    overall_status = "WARN";
  }

  return { overall_status, flags };
}
