const API_PATH_PREFIX = "/api";

function jsonError(status, message) {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function parseApiOrigin(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }

  try {
    const origin = new URL(value.trim());
    if (
      origin.protocol !== "https:" ||
      origin.username !== "" ||
      origin.password !== "" ||
      origin.pathname !== "/" ||
      origin.search !== "" ||
      origin.hash !== ""
    ) {
      return null;
    }

    return origin;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);
    const isApiRequest =
      requestUrl.pathname === API_PATH_PREFIX ||
      requestUrl.pathname.startsWith(`${API_PATH_PREFIX}/`);

    if (!isApiRequest) {
      return env.ASSETS.fetch(request);
    }

    const apiOrigin = parseApiOrigin(env.API_ORIGIN);
    if (!apiOrigin) {
      return jsonError(503, "A origem da API não está configurada no Worker.");
    }

    const apiPath = requestUrl.pathname.slice(API_PATH_PREFIX.length) || "/";
    const destination = new URL(`${apiPath}${requestUrl.search}`, apiOrigin);
    return fetch(new Request(destination, request));
  },
};
