import { SubmissionDetail, SubmissionSummary } from "../sharedTypes";

const BACKEND = (import.meta.env.REACT_APP_BACKEND_URL as string) || "";
const BASE = `${BACKEND}/api`;

function getToken(): string | null {
  return localStorage.getItem("labauth_token");
}

function authHeaders(): HeadersInit {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function handleResponse<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error ?? `HTTP ${res.status}`);
  }
  return json.data as T;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface LoginResult {
  token: string;
  user: { id: string; email: string; role: string };
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse<LoginResult>(res);
}

export async function register(email: string, password: string): Promise<LoginResult> {
  const res = await fetch(`${BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse<LoginResult>(res);
}

export async function seedUsers(): Promise<void> {
  await fetch(`${BASE}/auth/seed`, { method: "POST" });
}

// ─── Submissions ──────────────────────────────────────────────────────────────

export interface SubmitOptions {
  file: File;
  itar_ear_flagged: boolean;
  in_original_budget: boolean;
}

export async function submitPdf(opts: SubmitOptions): Promise<SubmissionDetail> {
  const form = new FormData();
  form.append("file", opts.file);
  form.append("itar_ear_flagged", String(opts.itar_ear_flagged));
  form.append("in_original_budget", String(opts.in_original_budget));

  const res = await fetch(`${BASE}/submissions`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  return handleResponse<SubmissionDetail>(res);
}

export async function getSubmissions(): Promise<SubmissionSummary[]> {
  const res = await fetch(`${BASE}/submissions`, {
    headers: authHeaders(),
  });
  return handleResponse<SubmissionSummary[]>(res);
}

export async function getSubmission(id: string): Promise<SubmissionDetail> {
  const res = await fetch(`${BASE}/submissions/${id}`, {
    headers: authHeaders(),
  });
  return handleResponse<SubmissionDetail>(res);
}
