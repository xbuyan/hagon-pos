import axios from "axios";

// Goes through the /api rewrite defined in next.config.js, which proxies to
// the Go server. Keeps the browser only ever talking to the Next.js origin.
export const api = axios.create({ baseURL: "/api" });

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("pos_admin_token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (typeof window !== "undefined" && err.response?.status === 401) {
      localStorage.removeItem("pos_admin_token");
      localStorage.removeItem("pos_admin_user");
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);
