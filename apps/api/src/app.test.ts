import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { env } from "./config/env.js";
import { app } from "./app.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("JSON request body limit", () => {
  it("rejects JSON bodies larger than 100 KiB with status 413", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(app)
      .post("/auth/login")
      .set("Origin", env.WEB_ORIGIN)
      .set("Content-Type", "application/json")
      .send({ value: "a".repeat(102_400) });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      message: "O corpo da requisição excede o limite permitido.",
    });
  });

  it("passes valid JSON within the limit to route validation", async () => {
    const response = await request(app)
      .post("/auth/login")
      .set("Origin", env.WEB_ORIGIN)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: "Informe e-mail e senha válidos.",
    });
  });
});
