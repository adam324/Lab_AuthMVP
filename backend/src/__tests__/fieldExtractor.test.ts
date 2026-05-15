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

  // Regression: pdf-parse produces text with double spaces, on-the-next-line
  // values, parenthetical "(PI):" labels, and multiple labels per line.
  describe("Messy real-world PDF text (regression)", () => {
    // Mirrors the actual extracted text shape from nih_approval_block.pdf
    const messyText = [
      "PURCHASE REQUISITION",
      "Date: May 6, 2026 Requisition Number: PR-2026-0043",
      "Vendor Quote",
      "Vendor: OptiView Systems Inc. Address: 456 Optics Blvd, Vision City, NY 10001 Quote",
      "Number: QV-OPTIVIEW-2026-002 Date: May 1, 2026",
      "Item Description: Advanced Fluorescence Microscope Model X-1000 Item Category:",
      "Laboratory  Equipment Unit  Price: ",
      "35,000.00",
      "Delivery Estimate: July 1, 2026",
      "Grant Budget",
      "Grant Number: R01DK789012 Principal Investigator (PI): Dr. Alex Chen Institution:",
      "City  Research  Institute Department:  Department  of  Cell  Biology Grant  End  Date:",
      "December 31, 2027",
    ].join("\n");

    it("extracts total_amount from 'Unit Price' label when value is on the next line", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.total_amount).toBe(35000);
    });

    it("extracts delivery_estimate from 'Delivery Estimate:' label", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.delivery_estimate).toBe("2026-07-01");
    });

    it("extracts grant_end_date even when label and value are on different lines with double spaces", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.grant_end_date).toBe("2027-12-31");
    });

    it("extracts grant_pi with '(PI):' parenthetical and Dr. title", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.grant_pi).toBe("Alex Chen");
    });

    it("trims trailing sibling labels from vendor_name", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.vendor_name).toBe("OptiView Systems Inc.");
    });

    it("trims trailing sibling labels from item_description", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.item_description).toBe("Advanced Fluorescence Microscope Model X-1000");
    });

    it("collapses double spaces in item_category and trims trailing labels", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.item_category).toBe("Laboratory Equipment");
    });

    it("extracts institution without swallowing the next 'Department:' label", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.institution).toBe("City Research Institute");
    });

    it("extracts department and stops at the next 'Grant End Date:' label", () => {
      const r = extractFields(messyText, { itar_ear_flagged: false, in_original_budget: false });
      expect(r.department).toBe("Department of Cell Biology");
    });
  });
});
