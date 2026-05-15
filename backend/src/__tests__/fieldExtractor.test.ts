import { extractFields } from "../services/fieldExtractor";

const attestation = { itar_ear_flagged: false, in_original_budget: true };

describe("Field Extractor", () => {

  describe("Dollar amount parsing", () => {
    it("extracts a total amount with dollar sign and commas", () => {
      const text = "Total Cost: $18,500.00\nVendor: Acme Corp";
      const result = extractFields(text, attestation);
      expect(result.total_amount).toBe(18500);
    });

    it("extracts a grand total without dollar sign", () => {
      const text = "Grand Total: 250,000.00 USD";
      const result = extractFields(text, attestation);
      expect(result.total_amount).toBe(250000);
    });

    it("returns null when no amount is present", () => {
      const text = "This document has no pricing information.";
      const result = extractFields(text, attestation);
      expect(result.total_amount).toBeNull();
    });
  });

  describe("Grant number extraction", () => {
    it("extracts a standard NIH grant number", () => {
      const text = "Grant Number: R01GM145823\nPI: Dr. Jane Smith";
      const result = extractFields(text, attestation);
      expect(result.grant_number).toBe("R01GM145823");
    });

    it("extracts a grant number from a label", () => {
      const text = "Award Number: P01CA123456-01A1";
      const result = extractFields(text, attestation);
      expect(result.grant_number).not.toBeNull();
    });
  });

  describe("Date normalisation", () => {
    it("normalises MM/DD/YYYY grant end date", () => {
      const text = "Grant End Date: 08/31/2027";
      const result = extractFields(text, attestation);
      expect(result.grant_end_date).toBe("2027-08-31");
    });

    it("normalises written month grant end date", () => {
      const text = "Project End Date: August 31, 2027";
      const result = extractFields(text, attestation);
      expect(result.grant_end_date).toBe("2027-08-31");
    });
  });

  describe("Document type detection", () => {
    it("detects a purchase requisition", () => {
      const text = "PURCHASE REQUISITION\nRequisition Number: PR-2026-0042";
      const result = extractFields(text, attestation);
      expect(result.document_types_found).toContain("purchase_requisition");
    });

    it("detects a sole-source justification", () => {
      const text = "SOLE-SOURCE JUSTIFICATION\nThis vendor is the only provider.";
      const result = extractFields(text, attestation);
      expect(result.document_types_found).toContain("sole_source_justification");
    });

    it("marks missing documents correctly", () => {
      const text = "PURCHASE REQUISITION\nRequisition Number: PR-2026-0042";
      const result = extractFields(text, attestation);
      expect(result.missing_documents).toContain("vendor_quote");
      expect(result.missing_documents).toContain("grant_budget");
      expect(result.missing_documents).toContain("justification_memo");
    });
  });

  describe("Vendor count estimation", () => {
    it("counts numbered vendor quotes", () => {
      const text = "Vendor Quote #1\nVendor Quote #2\nVendor Quote #3";
      const result = extractFields(text, attestation);
      expect(result.vendor_count).toBe(3);
    });

    it("returns 1 for sole-source documents", () => {
      const text = "SOLE SOURCE JUSTIFICATION\nOnly one vendor available.";
      const result = extractFields(text, attestation);
      expect(result.vendor_count).toBe(1);
    });
  });

  describe("Completeness score", () => {
    it("returns a higher score for more complete documents", () => {
      const complete = [
        "PURCHASE REQUISITION\nPR-2026-001",
        "Vendor: BioTech LLC",
        "Total Cost: $18,500",
        "Grant Number: R01GM145823",
        "PI: Dr. Jane Smith",
        "Grant End Date: 08/31/2027",
        "VENDOR QUOTE",
        "GRANT BUDGET",
        "JUSTIFICATION MEMO",
      ].join("\n");

      const sparse = "Some document with no labels";

      const completeResult = extractFields(complete, attestation);
      const sparseResult = extractFields(sparse, attestation);
      expect(completeResult.completeness_score).toBeGreaterThan(sparseResult.completeness_score);
    });
  });

  describe("Self-attestation passthrough", () => {
    it("preserves itar_ear_flagged = true", () => {
      const result = extractFields("", { itar_ear_flagged: true, in_original_budget: false });
      expect(result.itar_ear_flagged).toBe(true);
      expect(result.in_original_budget).toBe(false);
    });
  });
});
