import { useState, useCallback } from "react";
import {
  login as apiLogin,
  register as apiRegister,
  LoginResult,
} from "../services/api";

export interface AuthState {
  token: string | null;
  user: LoginResult["user"] | null;
}

function persist(result: LoginResult): void {
  localStorage.setItem("labauth_token", result.token);
  localStorage.setItem("labauth_user", JSON.stringify(result.user));
}

export function useAuth() {
  const [auth, setAuth] = useState<AuthState>(() => {
    const token = localStorage.getItem("labauth_token");
    const userRaw = localStorage.getItem("labauth_user");
    return {
      token,
      user: userRaw ? (JSON.parse(userRaw) as LoginResult["user"]) : null,
    };
  });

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

  return { auth, login, register, logout, isAuthenticated: !!auth.token };
}
