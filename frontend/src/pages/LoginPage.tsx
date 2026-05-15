import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate("/submit");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center bg-gray-50 px-4"
      data-testid="login-page"
    >
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-brand-700">LabAuth</h1>
          <p className="mt-2 text-gray-500">
            Equipment Purchase Authorization
          </p>
        </div>
        <form
          onSubmit={handleSubmit}
          className="bg-white shadow-md rounded-xl px-8 pt-8 pb-8 space-y-5"
          data-testid="login-form"
        >
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="you@institution.edu"
              data-testid="login-email-input"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
              data-testid="login-password-input"
            />
          </div>
          {error && (
            <p
              className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2"
              data-testid="login-error-message"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand-600 hover:bg-brand-700 text-white font-semibold py-2 rounded-lg transition disabled:opacity-50"
            data-testid="login-submit-button"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>

          <div className="text-center pt-2 text-sm text-gray-500">
            New to LabAuth?{" "}
            <Link
              to="/register"
              className="text-brand-600 hover:text-brand-700 font-medium"
              data-testid="login-to-register-link"
            >
              Create an account
            </Link>
          </div>

          <p className="text-xs text-center text-gray-400 pt-2 border-t border-gray-100">
            Pilot credentials:{" "}
            <span className="font-mono">requestor@labauth.dev</span> /{" "}
            <span className="font-mono">LabAuth2026!</span>
          </p>
        </form>
      </div>
    </div>
  );
}
