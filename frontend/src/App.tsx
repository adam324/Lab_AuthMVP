import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import SubmitPage from "./pages/SubmitPage";
import ResultsPage from "./pages/ResultsPage";

function NavBar() {
  const { auth, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <header
      className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between"
      data-testid="app-navbar"
    >
      <span className="font-bold text-brand-700 text-lg tracking-tight">
        LabAuth
      </span>
      {auth.user && (
        <div className="flex items-center gap-4">
          <span
            className="text-sm text-gray-500"
            data-testid="navbar-user-email"
          >
            {auth.user.email}
          </span>
          <span
            className="text-xs px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100"
            data-testid="navbar-user-role"
          >
            {auth.user.role}
          </span>
          <button
            onClick={handleLogout}
            className="text-sm text-gray-500 hover:text-gray-900 transition"
            data-testid="navbar-signout-button"
          >
            Sign out
          </button>
        </div>
      )}
    </header>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen flex flex-col">
      {isAuthenticated && <NavBar />}
      <main className="flex-1">
        <Routes>
          <Route
            path="/login"
            element={
              isAuthenticated ? (
                <Navigate to="/submit" replace />
              ) : (
                <LoginPage />
              )
            }
          />
          <Route
            path="/register"
            element={
              isAuthenticated ? (
                <Navigate to="/submit" replace />
              ) : (
                <RegisterPage />
              )
            }
          />
          <Route
            path="/submit"
            element={
              <ProtectedRoute>
                <SubmitPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/results/:id"
            element={
              <ProtectedRoute>
                <ResultsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="*"
            element={
              <Navigate
                to={isAuthenticated ? "/submit" : "/login"}
                replace
              />
            }
          />
        </Routes>
      </main>
    </div>
  );
}
