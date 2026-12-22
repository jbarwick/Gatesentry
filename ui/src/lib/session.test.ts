import { afterEach, expect, test, vi } from "vitest";
import AppAPI from "./api";
import { isSessionRequest, jwtExpiryMs, sessionAction } from "./session";

function tokenWithExp(expSeconds: number): string {
  const payload = btoa(JSON.stringify({ exp: expSeconds }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `hdr.${payload}.sig`;
}

test("jwtExpiryMs reads the exp claim in milliseconds", () => {
  expect(jwtExpiryMs(tokenWithExp(1_700_000_000))).toBe(1_700_000_000_000);
});

test("jwtExpiryMs rejects a token with no exp", () => {
  const payload = btoa(JSON.stringify({ username: "admin" })).replace(/=+$/, "");
  expect(jwtExpiryMs(`hdr.${payload}.sig`)).toBeNull();
  expect(jwtExpiryMs("not-a-jwt")).toBeNull();
  expect(jwtExpiryMs("")).toBeNull();
});

test("a stored token past exp logs out", () => {
  const exp = 1_700_000_000;
  expect(sessionAction(tokenWithExp(exp), exp * 1000)).toBe("logout");
  expect(sessionAction(tokenWithExp(exp), exp * 1000 - 1)).toBe("ok");
});

test("a malformed stored token logs out", () => {
  expect(sessionAction("not-a-jwt", 0)).toBe("logout");
});

test("no token is not a session", () => {
  expect(sessionAction(null, 0)).toBe("ok");
  expect(sessionAction("", 0)).toBe("ok");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("the session timer logs out when exp passes and no new token is stored", () => {
  vi.useFakeTimers();
  const mem = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => mem.get(key) ?? null,
    setItem: (key: string, value: string) => mem.set(key, value),
    removeItem: (key: string) => mem.delete(key),
  });
  const exp = Math.floor(Date.now() / 1000) + 2;
  const token = tokenWithExp(exp);
  const api = new AppAPI();
  let loggedOut = false;
  api.onUnauthorized(() => {
    loggedOut = true;
    api.setLoggedOut();
  });
  api.setLoggedIn(token);
  expect(loggedOut).toBe(false);
  vi.advanceTimersByTime(2000);
  expect(loggedOut).toBe(true);
  expect(api.loggedIn).toBe(false);
  expect(mem.get("jwt")).toBeUndefined();
});

test("401 on admin API ends the session and login does not", () => {
  expect(isSessionRequest("/gatesentry/api/settings/foo")).toBe(true);
  expect(isSessionRequest("http://monster-jj:9876/gatesentry/api/users")).toBe(
    true,
  );
  expect(isSessionRequest("/gatesentry/api/auth/token")).toBe(false);
  expect(isSessionRequest("https://example.com/other")).toBe(false);
});
