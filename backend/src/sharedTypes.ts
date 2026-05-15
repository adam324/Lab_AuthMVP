// ─── Extracted Document Data (Phase 1 output) ────────────────────────────────

export type DocumentType =
  | "purchase_requisition"
  | "vendor_quote"
  | "grant_budget"
  | "justification_memo"
  | "sole_source_justification";

export interface ExtractedData {
  vendor_name: string | null;
  item_description: string | null;
  item_category: string | null;
  total_amount: number | null;          // numeric USD
  grant_number: string | null;
  grant_pi: string | null;
  grant_end_date: string | null;        // ISO date string YYYY-MM-DD
  institution: string | null;
  department: string | null;
  document_types_found: DocumentType[];
  vendor_count: number;
  delivery_estimate: string | null;     // ISO date string YYYY-MM-DD
  justification_text: string | null;
  missing_documents: DocumentType[];
  completeness_score: number;           // 0–100
  // Self-attestation fields (replaces automated ITAR/NIH budget checks)
  itar_ear_flagged: boolean;
  in_original_budget: boolean;
}

// ─── Compliance Rules Engine (Phase 2 output) ────────────────────────────────

export type FlagSeverity = "info" | "warn" | "block";

export type OverallStatus = "CLEAR" | "WARN" | "BLOCKED" | "COMPLIANCE_REVIEW";

export interface ComplianceFlag {
  rule: string;
  severity: FlagSeverity;
  message: string;
  citation: string;                     // e.g. "2 CFR 200.320(a)(2)"
}

export interface ComplianceResult {
  overall_status: OverallStatus;
  flags: ComplianceFlag[];
}

// ─── Submission ───────────────────────────────────────────────────────────────

export type SubmissionStatus =
  | "PENDING_EXTRACTION"
  | "COMPLETED"
  | "FAILED";

export interface SubmissionSummary {
  id: string;
  status: SubmissionStatus;
  created_at: string;
}

export interface SubmissionDetail extends SubmissionSummary {
  extracted_data: ExtractedData | null;
  compliance_result: ComplianceResult | null;
  file_path: string;
}

// ─── API Response Shapes ──────────────────────────────────────────────────────

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  error: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;
