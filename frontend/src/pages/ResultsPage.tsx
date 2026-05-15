import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getSubmission } from "../services/api";
import {
  SubmissionDetail,
  ComplianceFlag,
  ExtractedData,
} from "../sharedTypes";

// ─── Status Badge ─────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<string, string> = {
  CLEAR: "bg-green-100 text-green-800 border-green-200",
  WARN: "bg-yellow-100 text-yellow-800 border-yellow-200",
  BLOCKED: "bg-red-100 text-red-800 border-red-200",
  COMPLIANCE_REVIEW: "bg-purple-100 text-purple-800 border-purple-200",
};

const STATUS_LABELS: Record<string, string> = {
  CLEAR: "Clear to Proceed",
  WARN: "Proceed with Caution",
  BLOCKED: "Blocked — Action Required",
  COMPLIANCE_REVIEW: "Compliance Officer Review Required",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center px-4 py-1.5 rounded-full border text-sm font-semibold ${
        STATUS_STYLES[status] ?? "bg-gray-100 text-gray-800"
      }`}
      data-testid="results-status-badge"
      data-status={status}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

// ─── Flag Card ────────────────────────────────────────────────────────────────

const FLAG_STYLES: Record<string, string> = {
  info: "border-blue-200 bg-blue-50",
  warn: "border-yellow-200 bg-yellow-50",
  block: "border-red-200 bg-red-50",
};

const FLAG_ICONS: Record<string, string> = {
  info: "i",
  warn: "!",
  block: "x",
};

function FlagCard({ flag, idx }: { flag: ComplianceFlag; idx: number }) {
  return (
    <div
      className={`rounded-xl border p-4 ${FLAG_STYLES[flag.severity] ?? ""}`}
      data-testid={`results-flag-card-${idx}`}
    >
      <div className="flex items-start gap-3">
        <span
          className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-white border text-xs font-bold text-gray-700 leading-none"
          data-testid={`results-flag-icon-${idx}`}
        >
          {FLAG_ICONS[flag.severity] ?? "?"}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span
              className="text-xs font-semibold uppercase tracking-wider text-gray-600"
              data-testid={`results-flag-rule-${idx}`}
            >
              {flag.rule.replace(/_/g, " ")}
            </span>
            <span
              className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-700"
              data-testid={`results-flag-severity-${idx}`}
            >
              {flag.severity}
            </span>
          </div>
          <p
            className="text-sm font-medium text-gray-900"
            data-testid={`results-flag-message-${idx}`}
          >
            {flag.message}
          </p>
          <p
            className="text-xs text-gray-500 mt-1 font-mono"
            data-testid={`results-flag-citation-${idx}`}
          >
            {flag.citation}
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Extracted Field Row ──────────────────────────────────────────────────────

function FieldRow({
  label,
  value,
  testid,
}: {
  label: string;
  value: string | number | null | undefined;
  testid: string;
}) {
  return (
    <div className="flex justify-between py-2 border-b border-gray-100 last:border-0">
      <span className="text-sm text-gray-500">{label}</span>
      <span
        className="text-sm font-medium text-gray-900 text-right max-w-xs truncate"
        data-testid={testid}
      >
        {value != null && value !== "" ? (
          String(value)
        ) : (
          <span className="text-gray-300 italic">Not detected</span>
        )}
      </span>
    </div>
  );
}

// ─── Completeness Bar ─────────────────────────────────────────────────────────

function CompletenessBar({ score }: { score: number }) {
  const color =
    score >= 80 ? "bg-green-500" : score >= 50 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div data-testid="results-completeness-bar">
      <div className="flex justify-between text-xs text-gray-500 mb-1">
        <span>Package Completeness</span>
        <span data-testid="results-completeness-score">{score}%</span>
      </div>
      <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [submission, setSubmission] = useState<SubmissionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    getSubmission(id)
      .then((data) => setSubmission(data))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load results"),
      );
  }, [id]);

  if (error) {
    return (
      <div
        className="max-w-2xl mx-auto py-12 px-4"
        data-testid="results-error-state"
      >
        <p className="text-red-600 bg-red-50 rounded-xl px-4 py-3 text-sm">
          {error}
        </p>
        <Link
          to="/submit"
          className="text-brand-600 text-sm mt-4 inline-block hover:underline"
          data-testid="results-back-link"
        >
          ← Submit another request
        </Link>
      </div>
    );
  }

  if (!submission) {
    return (
      <div
        className="max-w-2xl mx-auto py-12 px-4 text-center text-gray-500"
        data-testid="results-loading-state"
      >
        Loading results…
      </div>
    );
  }

  const extracted = submission.extracted_data as ExtractedData | null;
  const compliance = submission.compliance_result;

  return (
    <div
      className="max-w-3xl mx-auto py-10 px-4 space-y-8"
      data-testid="results-page"
    >
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Compliance Results
          </h1>
          <p
            className="text-xs text-gray-500 mt-1 font-mono"
            data-testid="results-submission-id"
          >
            Submission ID: {submission.id}
          </p>
        </div>
        {compliance && <StatusBadge status={compliance.overall_status} />}
      </div>

      {/* ── Compliance Flags ── */}
      {compliance && (
        <section data-testid="results-flags-section">
          <h2 className="text-base font-semibold text-gray-700 mb-3">
            Compliance Flags (
            <span data-testid="results-flag-count">
              {compliance.flags.length}
            </span>
            )
          </h2>
          {compliance.flags.length === 0 ? (
            <p
              className="text-sm text-green-700 bg-green-50 rounded-xl px-4 py-3 border border-green-200"
              data-testid="results-no-flags-message"
            >
              No compliance issues detected. This submission appears to meet
              all applicable requirements.
            </p>
          ) : (
            <div className="space-y-3" data-testid="results-flags-list">
              {compliance.flags.map((flag, i) => (
                <FlagCard key={i} flag={flag} idx={i} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Extracted Data ── */}
      {extracted && (
        <section
          className="bg-white rounded-xl border border-gray-200 p-6 space-y-4"
          data-testid="results-extracted-section"
        >
          <h2 className="text-base font-semibold text-gray-700">
            Extracted Fields
          </h2>

          <CompletenessBar score={extracted.completeness_score} />

          <div className="mt-2">
            <FieldRow
              label="Vendor"
              value={extracted.vendor_name}
              testid="results-field-vendor"
            />
            <FieldRow
              label="Item Description"
              value={extracted.item_description}
              testid="results-field-item-description"
            />
            <FieldRow
              label="Category"
              value={extracted.item_category}
              testid="results-field-category"
            />
            <FieldRow
              label="Total Amount"
              value={
                extracted.total_amount != null
                  ? `$${extracted.total_amount.toLocaleString()}`
                  : null
              }
              testid="results-field-total-amount"
            />
            <FieldRow
              label="Grant Number"
              value={extracted.grant_number}
              testid="results-field-grant-number"
            />
            <FieldRow
              label="Principal Investigator"
              value={extracted.grant_pi}
              testid="results-field-grant-pi"
            />
            <FieldRow
              label="Grant End Date"
              value={extracted.grant_end_date}
              testid="results-field-grant-end-date"
            />
            <FieldRow
              label="Institution"
              value={extracted.institution}
              testid="results-field-institution"
            />
            <FieldRow
              label="Department"
              value={extracted.department}
              testid="results-field-department"
            />
            <FieldRow
              label="Vendor Quotes"
              value={extracted.vendor_count}
              testid="results-field-vendor-count"
            />
            <FieldRow
              label="Delivery Estimate"
              value={extracted.delivery_estimate}
              testid="results-field-delivery-estimate"
            />
          </div>

          {/* Documents found */}
          <div className="pt-2">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
              Documents Detected
            </p>
            <div
              className="flex flex-wrap gap-2"
              data-testid="results-documents-list"
            >
              {extracted.document_types_found.map((d) => (
                <span
                  key={d}
                  className="px-2.5 py-1 bg-green-100 text-green-800 text-xs rounded-full border border-green-200"
                  data-testid={`results-doc-found-${d}`}
                >
                  {d.replace(/_/g, " ")}
                </span>
              ))}
              {extracted.missing_documents.map((d) => (
                <span
                  key={d}
                  className="px-2.5 py-1 bg-gray-100 text-gray-500 text-xs rounded-full border border-gray-200 line-through"
                  data-testid={`results-doc-missing-${d}`}
                >
                  {d.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          </div>

          {/* Attestation */}
          <div className="pt-2 border-t border-gray-100">
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
              Requestor Attestation
            </p>
            <div className="space-y-1">
              <p className="text-sm text-gray-700">
                ITAR/EAR flagged:{" "}
                <span
                  className={
                    extracted.itar_ear_flagged
                      ? "text-red-600 font-semibold"
                      : "text-green-700"
                  }
                  data-testid="results-attestation-itar"
                >
                  {extracted.itar_ear_flagged ? "Yes" : "No"}
                </span>
              </p>
              <p className="text-sm text-gray-700">
                In original budget:{" "}
                <span
                  className={
                    extracted.in_original_budget
                      ? "text-green-700"
                      : "text-red-600 font-semibold"
                  }
                  data-testid="results-attestation-budget"
                >
                  {extracted.in_original_budget ? "Yes" : "No"}
                </span>
              </p>
            </div>
          </div>
        </section>
      )}

      <Link
        to="/submit"
        className="text-brand-600 text-sm hover:underline inline-block"
        data-testid="results-submit-another-link"
      >
        ← Submit another request
      </Link>
    </div>
  );
}
