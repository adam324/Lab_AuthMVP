import {
  createContext,
  useCallback,
  useContext,
  useState,
  ReactNode,
} from "react";
import {
  login as apiLogin,
  register as apiRegister,
  LoginResult,
} from "../services/api";

export interface AuthState {
  token: string | null;
  user: LoginResult["user"] | null;
}

interface AuthContextValue {
  auth: AuthState;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadInitialState(): AuthState {
  const token = localStorage.getItem("labauth_token");
  const userRaw = localStorage.getItem("labauth_user");
  return {
    token,
    user: userRaw ? (JSON.parse(userRaw) as LoginResult["user"]) : null,
  };
}

function persist(result: LoginResult): void {
  localStorage.setItem("labauth_token", result.token);
  localStorage.setItem("labauth_user", JSON.stringify(result.user));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>(loadInitialState);

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiLogin(email, password);
    persist(result);
    setAuth({ token: result.token, user: result.user });
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const result = await apiRegister(email, password);
    persist(result);
    setAuth({ token: result.token, user: result.user });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("labauth_token");
    localStorage.removeItem("labauth_user");
    setAuth({ token: null, user: null });
  }, []);

  const value: AuthContextValue = {
    auth,
    isAuthenticated: !!auth.token,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
