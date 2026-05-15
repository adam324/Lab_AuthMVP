import { ExtractedData, DocumentType } from "../sharedTypes";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Searches for a pattern in text and returns the first capture group,
 * trimmed, or null if not found.
 */
function capture(text: string, pattern: RegExp): string | null {
  const match = text.match(pattern);
  return match?.[1]?.trim() ?? null;
}

/**
 * Parses a dollar amount string like "$12,345.67" or "12345.67" into a number.
 */
function parseDollarAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  const value = parseFloat(cleaned);
  return isNaN(value) ? null : value;
}

/**
 * Attempts to normalise a date string into ISO YYYY-MM-DD format.
 * Handles common US formats: MM/DD/YYYY, Month DD YYYY, YYYY-MM-DD.
 */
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
  missing: DocumentType[]
): number {
  // 50 points for required documents being present
  const docScore = Math.round((found.length / 4) * 50);

  // 50 points for core fields being populated
  const coreFields: Array<keyof ExtractedData> = [
    "vendor_name", "item_description", "total_amount",
    "grant_number", "grant_pi", "grant_end_date",
  ];
  const filledFields = coreFields.filter((f) => extracted[f] != null).length;
  const fieldScore = Math.round((filledFields / coreFields.length) * 50);

  return docScore + fieldScore;
}

// ─── Vendor Count ─────────────────────────────────────────────────────────────

/**
 * Estimates the number of distinct vendor quotes by counting quote/proposal
 * headers and unique vendor name patterns in the text.
 */
function estimateVendorCount(text: string): number {
  // Count explicit quote numbering (Quote 1, Quote 2, Vendor Quote #3, etc.)
  const numberedMatches = text.match(/(?:vendor\s+)?quote\s*#?\s*(\d+)/gi) ?? [];
  const numberedSet = new Set(numberedMatches.map((m) => m.toLowerCase()));
  if (numberedSet.size >= 2) return numberedSet.size;

  // Fall back to counting "From:" or "Submitted by:" blocks as vendor separators
  const fromMatches = text.match(/^From:\s*.+$/gim) ?? [];
  if (fromMatches.length >= 2) return fromMatches.length;

  // If a sole-source justification is present, vendor count is 1
  if (/sole[\s-]source|single[\s-]source/i.test(text)) return 1;

  // Default: assume 1 if we cannot determine
  return 1;
}

// ─── Field Extraction Patterns ────────────────────────────────────────────────

const PATTERNS = {
  // Vendor name: look for "Vendor:", "Supplier:", "From:", "Company:" labels
  vendor_name: [
    /(?:vendor|supplier|company|from)\s*:\s*([^\n\r,]+)/i,
    /(?:submitted\s+by|prepared\s+by)\s*:\s*([^\n\r,]+)/i,
  ],

  // Item description: look for "Item:", "Description:", "Equipment:", "Product:"
  item_description: [
    /(?:item|equipment|product|description)\s*:\s*([^\n\r]+)/i,
    /(?:item\s+description|equipment\s+description)\s*:\s*([^\n\r]+)/i,
  ],

  // Item category: common lab equipment categories
  item_category: [
    /(?:category|type|equipment\s+type)\s*:\s*([^\n\r,]+)/i,
  ],

  // Total amount: look for "Total:", "Amount:", "Total Cost:", "Grand Total:"
  total_amount: [
    /(?:total\s+(?:cost|amount|price)|grand\s+total|amount\s+requested)\s*:?\s*\$?([\d,]+(?:\.\d{2})?)/i,
    /\$\s*([\d,]+(?:\.\d{2})?)\s*(?:USD|dollars?)?(?:\s*total)?/i,
  ],

  // Grant number: NIH-style R01, R21, P01, U01, etc. or generic "Grant #"
  grant_number: [
    /\b([A-Z]\d{2}[A-Z]{2}\d{6}(?:-\d{2}[A-Z]\d)?)\b/,  // e.g. R01GM145823
    /(?:grant\s*(?:number|#|no\.?)|award\s*(?:number|#|no\.?))\s*:?\s*([A-Z0-9\-]+)/i,
  ],

  // PI name
  grant_pi: [
    /(?:principal\s+investigator|PI|P\.I\.)\s*:?\s*(?:Dr\.?\s*|Prof\.?\s*)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)/,
    /(?:investigator|researcher)\s*:\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)/,
  ],

  // Grant end date
  grant_end_date: [
    /(?:grant\s+end\s+date|project\s+end\s+date|period\s+of\s+performance\s+end|budget\s+period\s+end)\s*:?\s*([A-Za-z0-9\/\s,]+\d{4})/i,
    /(?:end\s+date|expiration\s+date)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i,
  ],

  // Institution
  institution: [
    /(?:institution|university|college|institute|organization)\s*:\s*([^\n\r,]+)/i,
    /(?:recipient\s+organization)\s*:\s*([^\n\r,]+)/i,
  ],

  // Department
  department: [
    /(?:department|dept\.?|division|school)\s*:\s*([^\n\r,]+)/i,
  ],

  // Delivery estimate
  delivery_estimate: [
    /(?:estimated\s+delivery|delivery\s+date|lead\s+time|expected\s+delivery)\s*:?\s*([A-Za-z0-9\/\s,\-]+\d{4})/i,
    /(?:ship(?:ping)?\s+date|arrival\s+date)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i,
  ],

  // Justification text block (grab up to 2000 chars after the justification header)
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

// ─── Main Extraction Function ─────────────────────────────────────────────────

/**
 * Takes the raw text of a procurement PDF and returns a structured
 * ExtractedData object. All logic is deterministic — no LLMs, no cloud APIs.
 *
 * Self-attestation fields (itar_ear_flagged, in_original_budget) are always
 * false here; they are set by the requestor on the submission form.
 */
export function extractFields(
  rawText: string,
  attestation: { itar_ear_flagged: boolean; in_original_budget: boolean }
): ExtractedData {
  const document_types_found = detectDocumentTypes(rawText);
  const missing_documents = computeMissingDocuments(document_types_found);
  const vendor_count = estimateVendorCount(rawText);

  const rawAmount = extractField(rawText, PATTERNS.total_amount);
  const total_amount = rawAmount ? parseDollarAmount(rawAmount) : null;

  const rawGrantEnd = extractField(rawText, PATTERNS.grant_end_date);
  const grant_end_date = rawGrantEnd ? normaliseDate(rawGrantEnd) : null;

  const rawDelivery = extractField(rawText, PATTERNS.delivery_estimate);
  const delivery_estimate = rawDelivery ? normaliseDate(rawDelivery) : null;

  const partial: Partial<ExtractedData> = {
    vendor_name:        extractField(rawText, PATTERNS.vendor_name),
    item_description:   extractField(rawText, PATTERNS.item_description),
    item_category:      extractField(rawText, PATTERNS.item_category),
    total_amount,
    grant_number:       extractField(rawText, PATTERNS.grant_number),
    grant_pi:           extractField(rawText, PATTERNS.grant_pi),
    grant_end_date,
    institution:        extractField(rawText, PATTERNS.institution),
    department:         extractField(rawText, PATTERNS.department),
    delivery_estimate,
    justification_text: extractField(rawText, PATTERNS.justification_text),
  };

  const completeness_score = computeCompletenessScore(partial, document_types_found, missing_documents);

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
