const base = import.meta.env.VITE_API_URL || "/api";
export function setToken(token) {
  token
    ? localStorage.setItem("stockwise-token", token)
    : localStorage.removeItem("stockwise-token");
}
export async function api(path, options = {}) {
  const token = localStorage.getItem("stockwise-token");
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return undefined;
  const body = await response.json();
  if (!response.ok) {
    const details = Array.isArray(body.details)
      ? body.details.map(({ field, message }) => `${field}: ${message}`).join(" · ")
      : "";
    throw new Error(details ? `${body.error || "Request failed"} ${details}` : body.error || "Request failed");
  }
  return body;
}
