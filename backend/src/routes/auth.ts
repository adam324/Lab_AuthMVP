import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../services/prisma";

export const authRouter: import("express").Router = Router();

// ─── POST /api/auth/login ─────────────────────────────────────────────────────
authRouter.post("/login", async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email || !password) {
    res.status(400).json({ success: false, error: "Email and password are required" });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    res.status(401).json({ success: false, error: "Invalid credentials" });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ success: false, error: "Invalid credentials" });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ success: false, error: "Server misconfiguration" });
    return;
  }

  const token = jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    secret,
    { expiresIn: "8h" }
  );

  res.json({
    success: true,
    data: {
      token,
      user: { id: user.id, email: user.email, role: user.role },
    },
  });
});

// ─── POST /api/auth/register ──────────────────────────────────────────────────
// Public registration for new requestors. Approver/Compliance roles are
// granted manually (or via the seed endpoint).
authRouter.post("/register", async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email || !password) {
    res.status(400).json({ success: false, error: "Email and password are required" });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ success: false, error: "Password must be at least 8 characters" });
    return;
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    res.status(400).json({ success: false, error: "Invalid email format" });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ success: false, error: "An account with this email already exists" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { email, passwordHash, role: "REQUESTOR" },
  });

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ success: false, error: "Server misconfiguration" });
    return;
  }
  const token = jwt.sign(
    { userId: user.id, email: user.email, role: user.role },
    secret,
    { expiresIn: "8h" }
  );

  res.status(201).json({
    success: true,
    data: {
      token,
      user: { id: user.id, email: user.email, role: user.role },
    },
  });
});

// ─── POST /api/auth/seed ──────────────────────────────────────────────────────
// Creates hardcoded pilot users. Only runs if users table is empty.
// Remove or gate behind an env flag before any public deployment.
authRouter.post("/seed", async (_req: Request, res: Response): Promise<void> => {
  const count = await prisma.user.count();
  if (count > 0) {
    res.json({ success: true, data: { message: "Users already seeded" } });
    return;
  }

  const pilotUsers = [
    { email: "requestor@labauth.dev", password: "LabAuth2026!", role: "REQUESTOR" as const },
    { email: "approver@labauth.dev",  password: "LabAuth2026!", role: "APPROVER" as const },
  ];

  for (const u of pilotUsers) {
    const passwordHash = await bcrypt.hash(u.password, 10);
    await prisma.user.create({ data: { email: u.email, passwordHash, role: u.role } });
  }

  res.json({ success: true, data: { message: "Pilot users created", count: pilotUsers.length } });
});
