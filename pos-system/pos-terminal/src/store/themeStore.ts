import { create } from "zustand";

export type Theme = "dark" | "light";

interface ThemeState {
  theme: Theme;
  toggleTheme: () => void;
}

function getStoredTheme(): Theme {
  return localStorage.getItem("pos_theme") === "light" ? "light" : "dark";
}

export const useThemeStore = create<ThemeState>((set) => ({
  theme: getStoredTheme(),
  toggleTheme: () =>
    set((state) => {
      const theme = state.theme === "dark" ? "light" : "dark";
      localStorage.setItem("pos_theme", theme);
      return { theme };
    }),
}));
