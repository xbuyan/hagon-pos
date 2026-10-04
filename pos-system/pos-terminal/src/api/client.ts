import axios from "axios";

function apiBaseUrl(configuredUrl: string | undefined): string {
  const base = (configuredUrl?.trim() || "http://localhost:8080").replace(/\/+$/, "");
  return /\/api$/i.test(base) ? base : `${base}/api`;
}

// VITE_API_URL may be either the server root or its /api endpoint.
const baseURL = apiBaseUrl(import.meta.env.VITE_API_URL);

export const api = axios.create({ baseURL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("pos_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem("pos_token");
      localStorage.removeItem("pos_user");
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);
