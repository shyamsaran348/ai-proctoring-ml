import axios from 'axios';

// Create a specialized Axios instance for Django backend
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/',
  timeout: 10000,
  withCredentials: true, // IMPORTANT: Allows Django Session cookies to traverse ports
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  }
});

// Create a separate instance for FormData (file uploads like Reference webcam snapshots)
export const apiForm = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/',
  timeout: 15000,
  withCredentials: true,
});

// CSRF extraction helper for Django
function getCookie(name) {
  let cookieValue = null;
  if (document.cookie && document.cookie !== '') {
    const cookies = document.cookie.split(';');
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim();
      // Does this cookie string begin with the name we want?
      if (cookie.substring(0, name.length + 1) === (name + '=')) {
        cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
        break;
      }
    }
  }
  return cookieValue;
}

// Request Interceptor to inject CSRF tokens dynamically if they exist
api.interceptors.request.use(
  (config) => {
    const csrfToken = getCookie('csrftoken');
    if (csrfToken) {
      config.headers['X-CSRFToken'] = csrfToken;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiForm.interceptors.request.use(
  (config) => {
    const csrfToken = getCookie('csrftoken');
    if (csrfToken) {
      config.headers['X-CSRFToken'] = csrfToken;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor to gracefully handle Unauthorized errors globally
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // DRF's SessionAuthentication returns 403 "Authentication credentials were not provided."
    // (not 401) when the session cookie has expired, so treat that as logged-out too.
    const status = error.response?.status;
    const detail = String(error.response?.data?.detail || '');
    const isLoggedOut = status === 401 || (status === 403 && detail.includes('credentials were not provided'));
    if (isLoggedOut && !String(error.config?.url || '').includes('/auth/session-check/')) {
      if (!window.location.pathname.includes('/login') && !window.location.pathname.includes('/register')) {
        // Only force redirect if we aren't already on an auth page, otherwise let the auth page handle the 401 logic
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
