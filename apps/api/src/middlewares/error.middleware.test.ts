import multer from "multer";
import express, { type Request, type Response } from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { handleUnexpectedError } from "./error.middleware.js";

const INTERNAL_ERROR_MESSAGE =
  "Não foi possível concluir a requisição. Tente novamente.";
const PRIVATE_ERROR_DETAILS =
  "database password=private-secret bearer token=private-token url=https://internal.example/path?token=private-url local=/srv/api/src/private-file.ts body=private-body";
const SENSITIVE_VALUES = [
  "private-secret",
  "private-token",
  "private-url",
  "private-file.ts",
  "private-body",
  "private-cookie",
  "sensitive-field-name",
];

afterEach(() => {
  vi.restoreAllMocks();
});

function createApp(environment: "development" | "production") {
  const app = express();
  app.set("env", environment);
  app.use(express.json());
  app.post("/unexpected", (_request, _response, next) => {
    next(new Error(PRIVATE_ERROR_DETAILS));
  });
  app.post("/multer/file-size", (_request, _response, next) => {
    next(createMulterError("LIMIT_FILE_SIZE"));
  });
  app.post("/multer/field-value", (_request, _response, next) => {
    next(createMulterError("LIMIT_FIELD_VALUE"));
  });
  app.post("/multer/unexpected-file", (_request, _response, next) => {
    next(createMulterError("LIMIT_UNEXPECTED_FILE"));
  });
  app.post("/json", (_request, response) => {
    response.status(200).json({ accepted: true });
  });
  app.get("/known", (_request, response) => {
    response.status(403).json({ message: "Token CSRF inválido." });
  });
  app.use(handleUnexpectedError);
  return app;
}

function createMulterError(
  code: ConstructorParameters<typeof multer.MulterError>[0],
): multer.MulterError {
  const error = new multer.MulterError(code, "sensitive-field-name");
  error.message = PRIVATE_ERROR_DETAILS;
  error.stack = PRIVATE_ERROR_DETAILS;
  return error;
}

describe.each(["development", "production"] as const)(
  "handleUnexpectedError in %s",
  (environment) => {
    it("returns a generic response and logs no internal error details", async () => {
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const response = await request(createApp(environment))
        .post("/unexpected?token=private-url")
        .set("Authorization", "Bearer private-token")
        .set("Cookie", "session=private-cookie")
        .send({ password: "private-body" });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ message: INTERNAL_ERROR_MESSAGE });
      const logs = JSON.stringify(consoleError.mock.calls);
      for (const value of SENSITIVE_VALUES) {
        expect(response.text).not.toContain(value);
        expect(logs).not.toContain(value);
      }
      expect(response.text).not.toContain("Error:");
      expect(consoleError).toHaveBeenCalledWith(
        "Erro inesperado ao processar requisição.",
        { method: "POST", errorCategory: "unexpected_error" },
      );
    });

    it.each([
      {
        path: "file-size",
        status: 413,
        message: "O arquivo excede o tamanho máximo permitido.",
        logCategory: "multipart_file_size_limit",
      },
      {
        path: "field-value",
        status: 413,
        message: "O campo enviado excede o tamanho máximo permitido.",
        logCategory: "multipart_field_value_limit",
      },
      {
        path: "unexpected-file",
        status: 400,
        message: "Os dados multipart enviados são inválidos.",
        logCategory: "multipart_unexpected_file",
      },
    ])(
      "handles Multer $path errors with safe status, response, and log category",
      async ({ path, status, message, logCategory }) => {
        const consoleError = vi
          .spyOn(console, "error")
          .mockImplementation(() => {});
        const response = await request(createApp(environment))
          .post(`/multer/${path}`)
          .send({});

        expect(response.status).toBe(status);
        expect(response.body).toEqual({ message });
        const logs = JSON.stringify(consoleError.mock.calls);
        for (const value of SENSITIVE_VALUES) {
          expect(response.text).not.toContain(value);
          expect(logs).not.toContain(value);
        }
        expect(consoleError).toHaveBeenCalledWith(
          "Erro inesperado ao processar requisição.",
          { method: "POST", errorCategory: logCategory },
        );
      },
    );

    it("keeps known route errors and their response format unchanged", async () => {
      const response = await request(createApp(environment)).get("/known");

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ message: "Token CSRF inválido." });
    });

    it("preserves safe status and JSON format for malformed request bodies", async () => {
      const response = await request(createApp(environment))
        .post("/json")
        .set("Content-Type", "application/json")
        .send('{"broken":');

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        message: "O JSON da requisição é inválido.",
      });
      expect(response.text).not.toContain("SyntaxError");
      expect(response.text).not.toContain("Unexpected end");
    });

    it("preserves the safe status for oversized request bodies", async () => {
      const response = await request(createApp(environment))
        .post("/json")
        .set("Content-Type", "application/json")
        .send(JSON.stringify("a".repeat(102_400)));

      expect(response.status).toBe(413);
      expect(response.body).toEqual({
        message: "O corpo da requisição excede o limite permitido.",
      });
    });
  },
);

describe("handleUnexpectedError after response headers are sent", () => {
  it("delegates the error to Express without trying to write another response", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const error = new Error(PRIVATE_ERROR_DETAILS);
    const request = { method: "GET", route: { path: "/stream" } } as Request;
    const response = {
      headersSent: true,
      status: vi.fn(),
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn();

    handleUnexpectedError(error, request, response, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
    const logs = JSON.stringify(consoleError.mock.calls);
    for (const value of SENSITIVE_VALUES) {
      expect(logs).not.toContain(value);
    }
    expect(consoleError).toHaveBeenCalledWith(
      "Erro inesperado ao processar requisição.",
      { method: "GET", errorCategory: "unexpected_error" },
    );
  });
});
