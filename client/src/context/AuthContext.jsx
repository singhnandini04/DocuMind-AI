// Purpose: Shares the signed-in user and auth actions across the client.

import { useState, useEffect } from "react";
import { AuthContext } from "./useAuth";

function readSession() {
  try {
    const user = JSON.parse(localStorage.getItem("app_user"));
    const token = localStorage.getItem("app_jwt_token");
    if (token && user?.id) return { user, token };
  } catch {
    // Ignore invalid stored profiles.
  }
  return {};
}

export function AuthProvider({ children }) {
  const [{ user, token }, setSession] = useState(readSession);

  useEffect(() => {
    const sync = event => {
      if (!event.key || ["app_user", "app_jwt_token"].includes(event.key)) setSession(readSession());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  // ── LOGIN: called after successful Google auth ─────────────
  const login = (newToken, newUser) => {
    localStorage.setItem("app_jwt_token", newToken);
    localStorage.setItem("app_user", JSON.stringify(newUser));
    setSession({ user: newUser, token: newToken });
  };

  // ── LOGOUT: clears everything ───────────────────────────────
  const logout = () => {
    localStorage.removeItem("app_jwt_token");
    localStorage.removeItem("app_user");
    setSession({});
  };

  return (
    <AuthContext.Provider
      key={user?.id ?? "guest"} value={{ user, token, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
