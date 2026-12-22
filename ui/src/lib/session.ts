// Admin JWT lifetime is enforced by the server (exp claim, one hour).
// The UI uses the same claim to leave the dashboard when the token expires
// and no new token has been stored.

export function jwtExpiryMs(token: string | null | undefined): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    let payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const pad = payload.length % 4;
    if (pad) payload += "=".repeat(4 - pad);
    const json = JSON.parse(atob(payload));
    if (typeof json.exp !== "number" || !Number.isFinite(json.exp)) return null;
    return json.exp * 1000;
  } catch {
    return null;
  }
}

// "logout" when a stored token is missing exp, is malformed, or is past exp.
// No token means there is no session to end.
export function sessionAction(
  token: string | null | undefined,
  now: number,
): "ok" | "logout" {
  if (!token) return "ok";
  const exp = jwtExpiryMs(token);
  if (exp == null || exp <= now) return "logout";
  return "ok";
}

export function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

// Admin API calls, except the login exchange, should end the session on 401.
export function isSessionRequest(input: RequestInfo | URL): boolean {
  const url = requestUrl(input);
  if (!url.includes("/api/")) return false;
  if (url.includes("/api/auth/token")) return false;
  return true;
}
