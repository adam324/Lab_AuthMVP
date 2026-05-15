import { z } from "zod";

const DocumentTypeEnum = z.enum([
  "purchase_requisition",
  "vendor_quote",
  "grant_budget",
  "justification_memo",
  "sole_source_justification",
]);

/**
 * Zod schema for the Phase 1 output.
 * Validates that the extracted data conforms to the expected shape
 * before it is stored or passed to the rules engine.
 */
export const ExtractedDataSchema = z.object({
  vendor_name:          z.string().nullable(),
  item_description:     z.string().nullable(),
  item_category:        z.string().nullable(),
  total_amount:         z.number().nullable(),
  grant_number:         z.string().nullable(),
  grant_pi:             z.string().nullable(),
  grant_end_date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  institution:          z.string().nullable(),
  department:           z.string().nullable(),
  document_types_found: z.array(DocumentTypeEnum),
  vendor_count:         z.number().int().min(0),
  delivery_estimate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  justification_text:   z.string().nullable(),
  missing_documents:    z.array(DocumentTypeEnum),
  completeness_score:   z.number().min(0).max(100),
  itar_ear_flagged:     z.boolean(),
  in_original_budget:   z.boolean(),
});

export type ValidatedExtractedData = z.infer<typeof ExtractedDataSchema>;
