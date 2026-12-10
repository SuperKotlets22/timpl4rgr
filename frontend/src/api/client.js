import axios from 'axios';
import { emitToast } from '../context/ToastContext';

const ACCESS_TOKEN_KEY = 'secops_access_token';
const REFRESH_TOKEN_KEY = 'secops_refresh_token';
const USER_KEY = 'secops_user';

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function saveSession({ accessToken, refreshToken, user }) {
  if (accessToken) localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Relative /api path works seamlessly over HTTP (:6113) and HTTPS (:6223) via Nginx without CORS/Mixed Content
const API_BASE_URL = process.env.REACT_APP_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let isRefreshing = false;
let failedQueue = [];

function processQueue(error, newToken = null) {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(newToken);
    }
  });
  failedQueue = [];
}

// Request Interceptor: inject Bearer JWT
api.interceptors.request.use(
  (config) => {
    const token = getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: handle 401 refresh flow, 403 Forbidden, and server errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config || {};
    const status = error.response ? error.response.status : null;
    const serverMessage =
      error.response && error.response.data && error.response.data.error
        ? error.response.data.error.message
        : null;

    const isAuthEndpoint =
      originalRequest.url &&
      (originalRequest.url.includes('/auth/login') ||
        originalRequest.url.includes('/auth/register') ||
        originalRequest.url.includes('/auth/refresh'));

    // 401 Unauthorized -> attempt silent JWT refresh once
    if (status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      const storedRefresh = getRefreshToken();
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          storedRefresh ? { refreshToken: storedRefresh } : {},
          { withCredentials: true }
        );
        const { accessToken, refreshToken, user } = refreshRes.data;
        saveSession({ accessToken, refreshToken, user });
        processQueue(null, accessToken);
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        clearSession();
        emitToast('warning', 'Сессия истекла или недействительна. Выполните вход.');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    // 403 Forbidden
    if (status === 403) {
      emitToast('error', serverMessage || 'Доступ запрещён: недостаточно прав для выполнения операции.');
    } else if (status === 429) {
      emitToast('warning', serverMessage || 'Слишком много запросов. Повторите позже.');
    } else if (status >= 500) {
      emitToast('error', serverMessage || 'Внутренняя ошибка сервера. Повторите попытку позже.');
    } else if (!error.response) {
      emitToast('error', 'Нет соединения с сервером API. Проверьте доступность сети.');
    }

    return Promise.reject(error);
  }
);

export default api;
