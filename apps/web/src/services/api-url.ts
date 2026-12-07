export function getApiBaseUrl(): string {
  if (!import.meta.env.DEV) {
    return "/api";
  }

  return import.meta.env.VITE_API_URL?.trim() || "http://localhost:3333";
}
