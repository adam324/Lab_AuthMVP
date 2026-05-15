import { ExtractedData, DocumentType } from "../sharedTypes";

// ─── Pre-normalisation ────────────────────────────────────────────────────────

/**
 * Normalises raw PDF text so the regex patterns can work reliably:
 *  - Collapses runs of inline whitespace (spaces/tabs) within a line into a
 *    single space. Many PDFs render letter-spaced text as words separated by
 *    multiple spaces (e.g. "Laboratory  Equipment", "City  Research  Institute").
 *  - Trims each line.
 *  - Preserves newlines so multi-line patterns (justification, doc detection)
 *    still work.
 */
function normalize(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n");
}

/**
 * Captured values from "Label: value" patterns frequently include trailing
 * sibling labels when multiple fields share one line. For example:
 *   "Vendor: OptiView Inc. Address: 456 Main St Quote Number: QV-001"
 * We want vendor = "OptiView Inc.", not the whole tail. This helper trims at
 * the first occurrence of a known label phrase followed by ":".
 *
 * Using a known-label list avoids accidentally trimming valid value words
 * that happen to be capitalized (e.g. "Microscope Model X-1000").
 */
const KNOWN_TRAILING_LABELS = [
  // Multi-word labels first so they win over their suffixes
  "Grant End Date",
  "Period of Performance",
  "Budget Period End",
  "Project End Date",
  "Expiration Date",
  "End Date",
  "Item Description",
  "Equipment Description",
  "Item Category",
  "Equipment Category",
  "Equipment Type",
  "Item Number",
  "Quote Number",
  "Grant Number",
  "Award Number",
  "Requisition Number",
  "PO Number",
  "Delivery Estimate",
  "Estimated Delivery",
  "Delivery Date",
  "Expected Delivery",
  "Lead Time",
  "Total Amount",
  "Total Cost",
  "Total Price",
  "Grand Total",
  "Unit Price",
  "Amount Requested",
  "Principal Investigator",
  "Subject",
  // Single-word labels
  "Address",
  "Vendor",
  "Supplier",
  "Department",
  "Institution",
  "University",
  "College",
  "Organization",
  "Category",
  "Type",
  "Date",
  "From",
  "To",
  "Description",
  "Item",
  "Equipment",
  "Product",
  "PI",
  "Investigator",
  "Researcher",
  "Quantity",
  "Price",
];

function stripTrailingLabels(s: string): string {
  let earliest = -1;
  for (const label of KNOWN_TRAILING_LABELS) {
    const re = new RegExp(`\\s+${label.replace(/ /g, "\\s+")}\\s*:`, "i");
    const m = s.match(re);
    if (m && m.index !== undefined) {
      if (earliest === -1 || m.index < earliest) earliest = m.index;
    }
  }
  if (earliest === -1) return s.trim();
  return s.slice(0, earliest).trim();
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function capture(text: string, pattern: RegExp): string | null {
  const match = text.match(pattern);
  return match?.[1]?.trim() ?? null;
}

function parseDollarAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  const value = parseFloat(cleaned);
  return isNaN(value) ? null : value;
}

function normaliseDate(raw: string): string | null {
  if (!raw) return null;

  // Already ISO
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();

  // MM/DD/YYYY or M/D/YYYY
  const slashMatch = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const [, m, d, y] = slashMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // "January 15, 2026" or "Jan 15 2026"
  const monthNames: Record<string, string> = {
    january: "01", february: "02", march: "03", april: "04",
    may: "05", june: "06", july: "07", august: "08",
    september: "09", october: "10", november: "11", december: "12",
    jan: "01", feb: "02", mar: "03", apr: "04",
    jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
  };
  const wordMatch = raw.match(/([A-Za-z]+)\s+(\d{1,2})[,\s]+(\d{4})/);
  if (wordMatch) {
    const [, monthStr, day, year] = wordMatch;
    const month = monthNames[monthStr.toLowerCase()];
    if (month) return `${year}-${month}-${day.padStart(2, "0")}`;
  }

  return null;
}

// ─── Document Type Detection ──────────────────────────────────────────────────

const DOCUMENT_TYPE_PATTERNS: Record<DocumentType, RegExp[]> = {
  purchase_requisition: [
    /purchase\s+requisition/i,
    /\bPR\s*#?\s*\d+/i,
    /requisition\s+number/i,
    /req(?:uisition)?\s+form/i,
  ],
  vendor_quote: [
    /vendor\s+quote/i,
    /price\s+quote/i,
    /quotation/i,
    /\bRFQ\b/i,
    /quote\s+#?\s*\d+/i,
    /proposal\s+#?\s*\d+/i,
    /quote\s+number/i,
  ],
  grant_budget: [
    /grant\s+budget/i,
    /budget\s+justification/i,
    /notice\s+of\s+award/i,
    /\bNOA\b/,
    /budget\s+period/i,
    /direct\s+costs/i,
  ],
  justification_memo: [
    /justification\s+memo/i,
    /pi\s+justification/i,
    /principal\s+investigator.*memo/i,
    /equipment\s+justification/i,
    /scientific\s+justification/i,
  ],
  sole_source_justification: [
    /sole[\s-]source/i,
    /single[\s-]source/i,
    /sole\s+vendor/i,
    /no\s+substitute/i,
    /proprietary/i,
  ],
};

function detectDocumentTypes(text: string): DocumentType[] {
  const found: DocumentType[] = [];
  for (const [type, patterns] of Object.entries(DOCUMENT_TYPE_PATTERNS)) {
    if (patterns.some((p) => p.test(text))) {
      found.push(type as DocumentType);
    }
  }
  return found;
}

function computeMissingDocuments(found: DocumentType[]): DocumentType[] {
  const required: DocumentType[] = [
    "purchase_requisition",
    "vendor_quote",
    "grant_budget",
    "justification_memo",
  ];
  return required.filter((d) => !found.includes(d));
}

function computeCompletenessScore(
  extracted: Partial<ExtractedData>,
  found: DocumentType[],
  _missing: DocumentType[]
): number {
  const docScore = Math.round((found.length / 4) * 50);
  const coreFields: Array<keyof ExtractedData> = [
    "vendor_name", "item_description", "total_amount",
    "grant_number", "grant_pi", "grant_end_date",
  ];
  const filledFields = coreFields.filter((f) => extracted[f] != null).length;
  const fieldScore = Math.round((filledFields / coreFields.length) * 50);
  return docScore + fieldScore;
}

// ─── Vendor Count ─────────────────────────────────────────────────────────────

function estimateVendorCount(text: string): number {
  const numberedMatches = text.match(/(?:vendor\s+)?quote\s*#?\s*(\d+)/gi) ?? [];
  const numberedSet = new Set(numberedMatches.map((m) => m.toLowerCase()));
  if (numberedSet.size >= 2) return numberedSet.size;

  const fromMatches = text.match(/^From:\s*.+$/gim) ?? [];
  if (fromMatches.length >= 2) return fromMatches.length;

  if (/sole[\s-]source|single[\s-]source/i.test(text)) return 1;
  return 1;
}

// ─── Field Extraction Patterns ────────────────────────────────────────────────

const PATTERNS = {
  vendor_name: [
    /\b(?:vendor|supplier|company|seller|from)\s*:\s*([^\n]+)/i,
    /\b(?:submitted\s+by|prepared\s+by)\s*:\s*([^\n]+)/i,
  ],

  // Specific labels first so they don't get swallowed by the generic ones
  item_description: [
    /\b(?:item\s+description|equipment\s+description|description\s+of\s+item)\s*:\s*([^\n]+)/i,
    /\b(?:item|equipment|product|description)\s*:\s*([^\n]+)/i,
  ],

  item_category: [
    /\b(?:item\s+category|equipment\s+type|equipment\s+category|category|type)\s*:\s*([^\n]+)/i,
  ],

  // Order matters: explicit "Total ..." labels first, "Unit Price" only as
  // fallback, and a bare $ amount as last resort.
  total_amount: [
    // Multi-word total labels with optional whitespace (incl. newline) between
    // label and value, optional $ sign, decimal optional.
    /\b(?:total\s+amount|totalamount|total\s+cost|total\s+price|grand\s+total|amount\s+requested|amount\s+due|extended\s+price|line\s+total|subtotal)\s*:?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i,
    // Unit price as fallback (single-item POs commonly omit a separate total)
    /\b(?:unit\s+price|price\s+per\s+unit)\s*:?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i,
    // Bare "$ 12,345.67" pattern as last resort
    /\$\s*([\d,]+(?:\.\d{2}))\s*(?:USD|dollars?)?/i,
  ],

  grant_number: [
    /\b([A-Z]\d{2}[A-Z]{2}\d{6}(?:-\d{2}[A-Z]\d)?)\b/,
    /\b(?:grant\s*(?:number|#|no\.?)|award\s*(?:number|#|no\.?))\s*:?\s*([A-Z0-9\-]+)/i,
  ],

  grant_pi: [
    // Match the label (mixed-case spelled out) with optional "(PI)" parenthetical
    // and optional title (Dr/Prof/etc). Limit the name to "First [M.] Last"
    // (2 words + optional middle initial) so trailing labels like "Institution"
    // don't get swallowed.
    /(?:[Pp]rincipal\s+[Ii]nvestigator|\b[Pp]\.?\s*[Ii]\.?\b)\s*(?:\([^)]+\))?\s*:\s*(?:Dr\.?\s*|Prof\.?\s*|Professor\s+|Mr\.?\s*|Ms\.?\s*|Mrs\.?\s*)?([A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]+)/,
    /\b(?:investigator|researcher)\s*:\s*(?:Dr\.?\s*|Prof\.?\s*)?([A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]+)/i,
  ],

  grant_end_date: [
    /\b(?:grant\s+end\s+date|project\s+end\s+date|period\s+of\s+performance\s+end|budget\s+period\s+end)\s*:?\s*([A-Za-z0-9\/\s,]+\d{4})/i,
    /\b(?:end\s+date|expiration\s+date)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i,
  ],

  institution: [
    /\b(?:institution|university|college|organization|recipient\s+organization)\s*:\s*([^\n]+)/i,
  ],

  department: [
    /\b(?:department|dept\.?|division|school)\s*:\s*([^\n]+)/i,
  ],

  delivery_estimate: [
    /\b(?:delivery\s+estimate|estimated\s+delivery|delivery\s+date|expected\s+delivery|lead\s+time)\s*:?\s*([A-Za-z0-9\/\s,\-]+\d{4})/i,
    /\b(?:ship(?:ping)?\s+date|arrival\s+date)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i,
  ],

  justification_text: [
    /(?:justification|scientific\s+justification|pi\s+memo|equipment\s+justification)\s*:?\s*\n([\s\S]{50,2000}?)(?:\n\n|\n[A-Z]|\z)/i,
  ],
};

function extractField(text: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const result = capture(text, pattern);
    if (result) return result;
  }
  return null;
}

// Fields that often share a line with siblings and need trailing-label cleanup
const STRIP_TRAILING_LABELS_FOR = new Set([
  "vendor_name",
  "item_description",
  "item_category",
  "institution",
  "department",
]);

function extractAndClean(
  text: string,
  field: keyof typeof PATTERNS,
): string | null {
  const raw = extractField(text, PATTERNS[field]);
  if (!raw) return null;
  return STRIP_TRAILING_LABELS_FOR.has(field) ? stripTrailingLabels(raw) : raw;
}

// ─── Main Extraction Function ─────────────────────────────────────────────────

export function extractFields(
  rawText: string,
  attestation: { itar_ear_flagged: boolean; in_original_budget: boolean }
): ExtractedData {
  const text = normalize(rawText);

  const document_types_found = detectDocumentTypes(text);
  const missing_documents = computeMissingDocuments(document_types_found);
  const vendor_count = estimateVendorCount(text);

  const rawAmount = extractField(text, PATTERNS.total_amount);
  const total_amount = rawAmount ? parseDollarAmount(rawAmount) : null;

  const rawGrantEnd = extractField(text, PATTERNS.grant_end_date);
  const grant_end_date = rawGrantEnd ? normaliseDate(rawGrantEnd) : null;

  const rawDelivery = extractField(text, PATTERNS.delivery_estimate);
  const delivery_estimate = rawDelivery ? normaliseDate(rawDelivery) : null;

  const partial: Partial<ExtractedData> = {
    vendor_name:        extractAndClean(text, "vendor_name"),
    item_description:   extractAndClean(text, "item_description"),
    item_category:      extractAndClean(text, "item_category"),
    total_amount,
    grant_number:       extractField(text, PATTERNS.grant_number),
    grant_pi:           extractField(text, PATTERNS.grant_pi),
    grant_end_date,
    institution:        extractAndClean(text, "institution"),
    department:         extractAndClean(text, "department"),
    delivery_estimate,
    justification_text: extractField(text, PATTERNS.justification_text),
  };

  const completeness_score = computeCompletenessScore(
    partial,
    document_types_found,
    missing_documents,
  );

  return {
    vendor_name:          partial.vendor_name ?? null,
    item_description:     partial.item_description ?? null,
    item_category:        partial.item_category ?? null,
    total_amount:         partial.total_amount ?? null,
    grant_number:         partial.grant_number ?? null,
    grant_pi:             partial.grant_pi ?? null,
    grant_end_date:       partial.grant_end_date ?? null,
    institution:          partial.institution ?? null,
    department:           partial.department ?? null,
    document_types_found,
    vendor_count,
    delivery_estimate:    partial.delivery_estimate ?? null,
    justification_text:   partial.justification_text ?? null,
    missing_documents,
    completeness_score,
    itar_ear_flagged:     attestation.itar_ear_flagged,
    in_original_budget:   attestation.in_original_budget,
  };
}
