import { describe, expect, it, vi } from "vitest";

import {
  calculateSessionExpiration,
  generateCsrfToken,
  generateSessionToken,
  hashToken,
} from "./session.js";

describe("session utilities", () => {
  it("generates a 32-byte URL-safe session token", () => {
    const token = generateSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("generates a 32-byte URL-safe CSRF token", () => {
    const token = generateCsrfToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("generates different values on consecutive token calls", () => {
    expect(generateSessionToken()).not.toBe(generateSessionToken());
    expect(generateCsrfToken()).not.toBe(generateCsrfToken());
  });

  it("returns the SHA-256 hex digest consistently", () => {
    const expectedHash =
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    expect(hashToken("abc")).toBe(expectedHash);
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("throws when hashToken receives a non-string at runtime", () => {
    expect(() => {
      // @ts-expect-error Test the runtime behavior for input outside the typed API.
      hashToken(123);
    }).toThrow(TypeError);
  });

  it("calculates the seven-day expiration without changing the input date", () => {
    const now = new Date("2026-01-02T03:04:05.000Z");
    const originalTime = now.getTime();

    expect(calculateSessionExpiration(now)).toEqual(
      new Date(originalTime + 7 * 24 * 60 * 60 * 1_000),
    );
    expect(now.getTime()).toBe(originalTime);
  });

  it("uses the current time when no date is provided", () => {
    const now = new Date("2026-01-02T03:04:05.000Z");

    vi.useFakeTimers();
    vi.setSystemTime(now);

    try {
      expect(calculateSessionExpiration()).toEqual(
        new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
