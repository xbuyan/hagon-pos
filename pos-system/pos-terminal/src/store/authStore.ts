import { create } from "zustand";
import { User } from "@/types";
import { api } from "@/api/client";

interface AuthState {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
}

function readStoredUser(): User | null {
  const token = localStorage.getItem("pos_token");
  const rawUser = localStorage.getItem("pos_user");
  if (!token || token.startsWith("demo-") || token === "demo-token-active" || !rawUser) {
    localStorage.removeItem("pos_token");
    localStorage.removeItem("pos_user");
    return null;
  }

  try {
    return JSON.parse(rawUser) as User;
  } catch {
    localStorage.removeItem("pos_user");
    localStorage.removeItem("pos_token");
    return null;
  }
}

readStoredUser();
const storedToken = localStorage.getItem("pos_token");

export const useAuthStore = create<AuthState>((set) => ({
  user: readStoredUser(),
  token: storedToken,

  login: async (email, password) => {
    const res = await api.post<{ token: string; user: User }>("/auth/login", {
      email,
      password,
    });
    localStorage.setItem("pos_token", res.data.token);
    localStorage.setItem("pos_user", JSON.stringify(res.data.user));
    set({ token: res.data.token, user: res.data.user });
    return res.data.user;
  },

  logout: () => {
    localStorage.removeItem("pos_token");
    localStorage.removeItem("pos_user");
    set({ token: null, user: null });
  },
}));
