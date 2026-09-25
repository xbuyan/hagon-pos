import { create } from "zustand";
import { User, Role } from "@/types";
import { api } from "@/api/client";
import { INITIAL_USERS } from "@/api/demoData";

interface AuthState {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  switchUser: (role: Role) => void;
  logout: () => void;
}

const storedUser = localStorage.getItem("pos_user");
const defaultUser: User = {
  id: "usr-1",
  name: "Alex Kamau",
  email: "admin@example.com",
  role: "admin",
  role_id: "role-admin",
  role_name: "Administrator",
  store_id: "store-1",
  store_name: "Main Flagship Store",
  active: true,
};

export const useAuthStore = create<AuthState>((set) => ({
  user: storedUser ? (JSON.parse(storedUser) as User) : defaultUser,
  token: localStorage.getItem("pos_token") || "demo-token-active",

  login: async (email, password) => {
    try {
      const res = await api.post("/auth/login", { email, password });
      const { token, user } = res.data;
      localStorage.setItem("pos_token", token);
      localStorage.setItem("pos_user", JSON.stringify(user));
      set({ token, user });
    } catch (err: any) {
      // If server is not reachable, check demo accounts
      const matched = INITIAL_USERS.find(
        (u) => u.email.toLowerCase() === email.toLowerCase()
      );
      if (matched) {
        const dummyToken = `demo-${matched.role}-${Date.now()}`;
        localStorage.setItem("pos_token", dummyToken);
        localStorage.setItem("pos_user", JSON.stringify(matched));
        set({ token: dummyToken, user: matched });
        return;
      }
      throw err;
    }
  },

  switchUser: (role: Role) => {
    const matched = INITIAL_USERS.find((u) => u.role === role) || {
      ...defaultUser,
      role,
      role_name: role.toUpperCase(),
    };
    localStorage.setItem("pos_user", JSON.stringify(matched));
    set({ user: matched });
  },

  logout: () => {
    localStorage.removeItem("pos_token");
    localStorage.removeItem("pos_user");
    set({ token: null, user: null });
  },
}));
