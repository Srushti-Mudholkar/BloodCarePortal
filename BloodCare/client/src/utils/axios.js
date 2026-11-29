import axios from "axios";
import store from "../redux/store.js";
import { logout } from "../redux/authSlice.js";

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api/v1",
});

// Attach token to every request automatically
API.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      store.dispatch(logout());
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);


export default API;

   