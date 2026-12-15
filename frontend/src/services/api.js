import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('zkvault_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url?.includes('/auth/')) {
      const refreshToken = localStorage.getItem('zkvault_refresh_token');
      if (!refreshToken) {
        return Promise.reject(error);
      }

      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${API_BASE_URL}/auth/refresh`, { refreshToken })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const { data } = await refreshPromise;
        localStorage.setItem('zkvault_access_token', data.accessToken);
        localStorage.setItem('zkvault_refresh_token', data.refreshToken);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(original);
      } catch {
        localStorage.removeItem('zkvault_access_token');
        localStorage.removeItem('zkvault_refresh_token');
        localStorage.removeItem('zkvault_user');
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(err, fallback = 'Operation failed') {
  return err?.response?.data?.error || err?.message || fallback;
}

export default api;
