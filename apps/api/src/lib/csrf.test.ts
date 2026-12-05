import { describe, expect, it } from "vitest";

import { csrfTokenCorrespondeAoHash } from "./csrf.js";
import { hashToken } from "./session.js";

describe("csrfTokenCorrespondeAoHash", () => {
  it("accepts a token when its hash matches", () => {
    const token = "csrf-token-valido";

    expect(csrfTokenCorrespondeAoHash(token, hashToken(token))).toBe(true);
  });

  it("rejects a token when its hash does not match", () => {
    expect(csrfTokenCorrespondeAoHash("token-incorreto", hashToken("token-valido"))).toBe(
      false,
    );
  });

  it("rejects empty or malformed stored hashes", () => {
    expect(csrfTokenCorrespondeAoHash("csrf-token-valido", "")).toBe(false);
    expect(csrfTokenCorrespondeAoHash("csrf-token-valido", "hash-invalido")).toBe(false);
  });

  it("compares an empty token as an ordinary string", () => {
    expect(csrfTokenCorrespondeAoHash("", hashToken(""))).toBe(true);
    expect(csrfTokenCorrespondeAoHash("", hashToken("outro-token"))).toBe(false);
  });

  it("throws when a token argument has an invalid runtime type", () => {
    expect(() => {
      // @ts-expect-error Test the runtime behavior for input outside the typed API.
      csrfTokenCorrespondeAoHash(123, hashToken("token"));
    }).toThrow(TypeError);
  });

  it("throws when the stored hash has an invalid runtime type", () => {
    expect(() => {
      // @ts-expect-error Test the runtime behavior for input outside the typed API.
      csrfTokenCorrespondeAoHash("token", 123);
    }).toThrow(TypeError);
  });
});
