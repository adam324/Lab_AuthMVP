import React, { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { submitPdf } from "../services/api";

export default function SubmitPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [itarFlagged, setItarFlagged] = useState(false);
  const [inOriginalBudget, setInOriginalBudget] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileDrop(e: React.DragEvent) {
    e.preventDefault();
    const dropped = e.dataTransfer.files[0];
    if (dropped?.type === "application/pdf") {
      setFile(dropped);
      setError(null);
    } else {
      setError("Only PDF files are accepted.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF file.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const result = await submitPdf({
        file,
        itar_ear_flagged: itarFlagged,
        in_original_budget: inOriginalBudget,
      });
      navigate(`/results/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto py-12 px-4" data-testid="submit-page">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">
        New Purchase Request
      </h1>
      <p className="text-gray-500 text-sm mb-8">
        Upload your procurement package PDF. The system will extract the
        relevant fields and run all applicable compliance checks automatically.
      </p>

      <form onSubmit={handleSubmit} className="space-y-6" data-testid="submit-form">
        {/* ── Drop Zone ── */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleFileDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-gray-300 rounded-xl p-10 text-center cursor-pointer hover:border-brand-500 transition"
          data-testid="submit-dropzone"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            data-testid="submit-file-input"
          />
          {file ? (
            <div data-testid="submit-file-preview">
              <p className="font-medium text-brand-700">{file.name}</p>
              <p className="text-xs text-gray-400 mt-1">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
          ) : (
            <div>
              <p className="text-gray-600">
                Drag and drop your PDF here, or click to browse
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Maximum file size: 25 MB
              </p>
            </div>
          )}
        </div>

        {/* ── Self-Attestation ── */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-amber-800 uppercase tracking-wide">
            Requestor Attestation
          </h2>
          <p className="text-xs text-amber-700">
            The following questions cannot be determined automatically from the
            document. Please answer accurately — your responses are recorded.
          </p>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={itarFlagged}
              onChange={(e) => setItarFlagged(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              data-testid="submit-itar-checkbox"
            />
            <span className="text-sm text-gray-800">
              This equipment may be subject to{" "}
              <strong>ITAR or EAR export control</strong> restrictions (e.g.,
              it could be used for defense applications or is controlled under
              the Commerce Control List).
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={inOriginalBudget}
              onChange={(e) => setInOriginalBudget(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              data-testid="submit-budget-checkbox"
            />
            <span className="text-sm text-gray-800">
              This equipment is included in the{" "}
              <strong>original approved grant budget</strong> (i.e., it was
              listed as a line item in the budget submitted with the grant
              application).
            </span>
          </label>
        </div>

        {error && (
          <p
            className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-3"
            data-testid="submit-error-message"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading || !file}
          className="w-full bg-brand-600 hover:bg-brand-700 text-white font-semibold py-3 rounded-xl transition disabled:opacity-50 text-sm"
          data-testid="submit-submit-button"
        >
          {loading ? "Processing…" : "Submit for Compliance Check"}
        </button>
      </form>
    </div>
  );
}
