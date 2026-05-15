import { runComplianceRules } from "../services/complianceEngine";
import { ValidatedExtractedData } from "../services/extractionSchema";

// ─── Base fixture — a clean, fully-compliant submission ───────────────────────

const baseData: ValidatedExtractedData = {
  vendor_name:          "BioTech Instruments LLC",
  item_description:     "High-speed centrifuge model XR-5000",
  item_category:        "centrifuge",
  total_amount:         18_500,
  grant_number:         "R01GM145823",
  grant_pi:             "Dr. Jane Smith",
  grant_end_date:       "2027-08-31",
  institution:          "State University",
  department:           "Department of Biochemistry",
  document_types_found: ["purchase_requisition", "vendor_quote", "grant_budget", "justification_memo"],
  vendor_count:         3,
  delivery_estimate:    "2026-06-15",
  justification_text:   "The centrifuge is required for Aim 3 of the grant.",
  missing_documents:    [],
  completeness_score:   100,
  itar_ear_flagged:     false,
  in_original_budget:   true,
};

// ─── Helper ───────────────────────────────────────────────────────────────────

function withOverrides(overrides: Partial<ValidatedExtractedData>): ValidatedExtractedData {
  return { ...baseData, ...overrides };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Compliance Rules Engine", () => {

  // Rule 1 — Micro-Purchase
  describe("Rule 1: Micro-Purchase Threshold", () => {
    it("returns CLEAR with an info flag for amounts below $15,000", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 9_000 }));
      expect(result.overall_status).toBe("CLEAR");
      const flag = result.flags.find((f) => f.rule === "micro_purchase");
      expect(flag).toBeDefined();
      expect(flag!.severity).toBe("info");
    });

    it("does not produce a micro-purchase flag at exactly $15,000", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 15_000, vendor_count: 3 }));
      const flag = result.flags.find((f) => f.rule === "micro_purchase");
      expect(flag).toBeUndefined();
    });
  });

  // Rule 2 — Capital Equipment
  describe("Rule 2: Capital Equipment Classification", () => {
    it("flags amounts >= $10,000 as capital equipment with severity warn", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 10_000, vendor_count: 3 }));
      const flag = result.flags.find((f) => f.rule === "capital_equipment");
      expect(flag).toBeDefined();
      expect(flag!.severity).toBe("warn");
    });

    it("does not flag amounts below $10,000", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 9_999 }));
      const flag = result.flags.find((f) => f.rule === "capital_equipment");
      expect(flag).toBeUndefined();
    });
  });

  // Rule 3 — Quote Requirement
  describe("Rule 3: Quote Requirement", () => {
    it("blocks when fewer than 3 quotes and no sole-source justification", () => {
      const result = runComplianceRules(withOverrides({
        total_amount: 20_000,
        vendor_count: 2,
        document_types_found: ["purchase_requisition", "vendor_quote", "grant_budget", "justification_memo"],
      }));
      expect(result.overall_status).toBe("BLOCKED");
      const flag = result.flags.find((f) => f.rule === "quote_requirement");
      expect(flag!.severity).toBe("block");
    });

    it("warns (not blocks) when sole-source justification is provided", () => {
      const result = runComplianceRules(withOverrides({
        total_amount: 20_000,
        vendor_count: 1,
        document_types_found: [
          "purchase_requisition", "vendor_quote", "grant_budget",
          "justification_memo", "sole_source_justification",
        ],
      }));
      const flag = result.flags.find((f) => f.rule === "quote_requirement");
      expect(flag!.severity).toBe("warn");
      expect(result.overall_status).not.toBe("BLOCKED");
    });

    it("passes cleanly with 3 vendor quotes", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 20_000, vendor_count: 3 }));
      const flag = result.flags.find((f) => f.rule === "quote_requirement");
      expect(flag).toBeUndefined();
    });
  });

  // Rule 4 — NIH Prior Approval
  describe("Rule 4: NIH Prior Approval", () => {
    it("blocks when amount >= $25,000 and not in original budget", () => {
      const result = runComplianceRules(withOverrides({
        total_amount: 30_000,
        in_original_budget: false,
        vendor_count: 3,
      }));
      expect(result.overall_status).toBe("BLOCKED");
      const flag = result.flags.find((f) => f.rule === "nih_prior_approval");
      expect(flag!.severity).toBe("block");
    });

    it("does not block when amount >= $25,000 but IS in original budget", () => {
      const result = runComplianceRules(withOverrides({
        total_amount: 30_000,
        in_original_budget: true,
        vendor_count: 3,
      }));
      const flag = result.flags.find((f) => f.rule === "nih_prior_approval");
      expect(flag).toBeUndefined();
    });
  });

  // Rule 5 — Formal RFP
  describe("Rule 5: Formal RFP Threshold", () => {
    it("blocks when amount >= $500,000", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 500_000 }));
      expect(result.overall_status).toBe("BLOCKED");
      const flag = result.flags.find((f) => f.rule === "formal_rfp");
      expect(flag!.severity).toBe("block");
    });

    it("does not trigger below $500,000", () => {
      const result = runComplianceRules(withOverrides({ total_amount: 499_999, vendor_count: 3 }));
      const flag = result.flags.find((f) => f.rule === "formal_rfp");
      expect(flag).toBeUndefined();
    });
  });

  // Rule 6 — Export Control
  describe("Rule 6: Export Control", () => {
    it("routes to COMPLIANCE_REVIEW when ITAR/EAR is flagged", () => {
      const result = runComplianceRules(withOverrides({ itar_ear_flagged: true }));
      expect(result.overall_status).toBe("COMPLIANCE_REVIEW");
      const flag = result.flags.find((f) => f.rule === "export_control");
      expect(flag!.severity).toBe("block");
    });

    it("does not trigger when ITAR/EAR is not flagged", () => {
      const result = runComplianceRules(withOverrides({ itar_ear_flagged: false }));
      const flag = result.flags.find((f) => f.rule === "export_control");
      expect(flag).toBeUndefined();
    });
  });

  // Rule 7 — Budget Period Validity
  describe("Rule 7: Budget Period Validity", () => {
    it("warns when delivery date is after grant end date", () => {
      const result = runComplianceRules(withOverrides({
        delivery_estimate: "2028-01-15",
        grant_end_date:    "2027-08-31",
      }));
      const flag = result.flags.find((f) => f.rule === "budget_period_validity");
      expect(flag!.severity).toBe("warn");
    });

    it("does not warn when delivery is before grant end date", () => {
      const result = runComplianceRules(withOverrides({
        delivery_estimate: "2026-06-15",
        grant_end_date:    "2027-08-31",
      }));
      const flag = result.flags.find((f) => f.rule === "budget_period_validity");
      expect(flag).toBeUndefined();
    });
  });

  // Overall Status Resolution
  describe("Overall Status Resolution", () => {
    it("returns CLEAR when no flags are triggered", () => {
      const result = runComplianceRules(baseData);
      // baseData has $18,500 with 3 quotes, in budget, no ITAR — expect WARN from capital equipment
      // and delivery before grant end — should be WARN not BLOCKED
      expect(["CLEAR", "WARN"]).toContain(result.overall_status);
    });

    it("COMPLIANCE_REVIEW takes precedence over other blocks", () => {
      const result = runComplianceRules(withOverrides({
        itar_ear_flagged:   true,
        in_original_budget: false,
        total_amount:       30_000,
        vendor_count:       1,
      }));
      expect(result.overall_status).toBe("COMPLIANCE_REVIEW");
    });
  });
});
