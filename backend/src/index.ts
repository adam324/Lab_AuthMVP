import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import { authRouter } from "./routes/auth";
import { submissionsRouter } from "./routes/submissions";

const app: import("express").Express = express();
const PORT = process.env.PORT ?? 3001;
const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "./uploads";

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL ?? "http://localhost:5173" }));
app.use(express.json());

// Serve uploaded files (for PDF viewer in Phase 3)
app.use("/uploads", express.static(path.resolve(UPLOAD_DIR)));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use("/api/auth", authRouter);
app.use("/api/submissions", submissionsRouter);

// ─── Health check ─────────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`LabAuth backend running on http://localhost:${PORT}`);
});

export default app;
