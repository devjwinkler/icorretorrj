export class ApiConfigurationError extends Error {
  constructor() {
    super(
      "VITE_API_URL não está configurada para produção. Defina essa variável no ambiente de build antes de chamar a API.",
    );
    this.name = "ApiConfigurationError";
  }
}

export function getApiBaseUrl(): string {
  const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

  if (configuredApiUrl) {
    return configuredApiUrl;
  }

  if (import.meta.env.DEV) {
    return "http://localhost:3333";
  }

  throw new ApiConfigurationError();
}
