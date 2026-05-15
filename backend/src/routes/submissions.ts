import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth";
import { uploadMiddleware } from "../middleware/upload";
import { extractRawText } from "../services/pdfExtractor";
import { extractFields } from "../services/fieldExtractor";
import { ExtractedDataSchema } from "../services/extractionSchema";
import { runComplianceRules } from "../services/complianceEngine";
import prisma from "../services/prisma";

export const submissionsRouter: import("express").Router = Router();

// All submission routes require authentication
submissionsRouter.use(requireAuth);

// ─── POST /api/submissions ────────────────────────────────────────────────────
// Upload a PDF, run Phase 1 extraction + Phase 2 rules engine synchronously.
submissionsRouter.post(
  "/",
  (req: Request, res: Response, next) => {
    uploadMiddleware(req, res, (err) => {
      if (err) {
        res.status(400).json({ success: false, error: err.message });
        return;
      }
      next();
    });
  },
  async (req: Request, res: Response): Promise<void> => {
    if (!req.file) {
      res.status(400).json({ success: false, error: "No PDF file provided" });
      return;
    }

    // Parse self-attestation fields from the multipart form body
    const itar_ear_flagged  = req.body.itar_ear_flagged  === "true";
    const in_original_budget = req.body.in_original_budget === "true";

    // Create the submission record immediately so we have an ID
    const submission = await prisma.submission.create({
      data: {
        requestorId:      req.user!.userId,
        status:           "PENDING_EXTRACTION",
        filePath:         req.file.path,
        originalFilename: req.file.originalname,
      },
    });

    try {
      // ── Phase 1: Extract ──────────────────────────────────────────────────
      let text: string;
      try {
        const raw = await extractRawText(req.file.path);
        text = raw.text;
      } catch (parseErr) {
        await prisma.submission.update({
          where: { id: submission.id },
          data: { status: "FAILED" },
        });
        const detail =
          parseErr instanceof Error ? parseErr.message : "Unknown error";
        console.error("PDF parse error:", detail);
        res.status(422).json({
          success: false,
          error:
            "Could not parse this PDF. The file may be corrupted, password-protected, or scanned without OCR. Please try a different file.",
        });
        return;
      }
      const raw = extractFields(text, { itar_ear_flagged, in_original_budget });

      // Validate extracted data against schema
      const parseResult = ExtractedDataSchema.safeParse(raw);
      if (!parseResult.success) {
        await prisma.submission.update({
          where: { id: submission.id },
          data: { status: "FAILED" },
        });
        res.status(422).json({
          success: false,
          error: "Extraction schema validation failed",
          details: parseResult.error.flatten(),
        });
        return;
      }

      const extractedData = parseResult.data;

      // ── Phase 2: Compliance Rules ─────────────────────────────────────────
      const complianceResult = runComplianceRules(extractedData);

      // Persist both results and mark as COMPLETED
      await prisma.submission.update({
        where: { id: submission.id },
        data: {
          status:           "COMPLETED",
          extractedData:    extractedData as object,
          complianceResult: complianceResult as object,
        },
      });

      res.status(201).json({
        success: true,
        data: {
          id:                submission.id,
          status:            "COMPLETED",
          extracted_data:    extractedData,
          compliance_result: complianceResult,
        },
      });
    } catch (err) {
      // Mark as failed and surface the error
      await prisma.submission.update({
        where: { id: submission.id },
        data: { status: "FAILED" },
      });
      console.error("Submission processing error:", err);
      res.status(500).json({
        success: false,
        error: "Failed to process submission",
      });
    }
  }
);

// ─── GET /api/submissions ─────────────────────────────────────────────────────
submissionsRouter.get("/", async (req: Request, res: Response): Promise<void> => {
  const submissions = await prisma.submission.findMany({
    where: { requestorId: req.user!.userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      originalFilename: true,
      createdAt: true,
    },
  });

  res.json({
    success: true,
    data: submissions.map((s) => ({
      id: s.id,
      status: s.status,
      original_filename: s.originalFilename,
      created_at: s.createdAt.toISOString(),
    })),
  });
});

// ─── GET /api/submissions/:id ─────────────────────────────────────────────────
submissionsRouter.get("/:id", async (req: Request, res: Response): Promise<void> => {
  const submission = await prisma.submission.findUnique({
    where: { id: req.params.id },
  });

  if (!submission) {
    res.status(404).json({ success: false, error: "Submission not found" });
    return;
  }

  // Requestors can only see their own submissions
  if (req.user!.role === "REQUESTOR" && submission.requestorId !== req.user!.userId) {
    res.status(403).json({ success: false, error: "Forbidden" });
    return;
  }

  res.json({
    success: true,
    data: {
      id:                submission.id,
      status:            submission.status,
      original_filename: submission.originalFilename,
      file_path:         submission.filePath,
      created_at:        submission.createdAt.toISOString(),
      extracted_data:    submission.extractedData,
      compliance_result: submission.complianceResult,
    },
  });
});
