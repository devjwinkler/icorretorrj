import express from "express";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import { receberImagensDoImovel } from "./imovel-upload.middleware.js";

const IMAGE_SOURCE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="red"/></svg>',
);

let JPEG_IMAGE: Buffer;
let PNG_IMAGE: Buffer;

const app = express();

app.post("/inspect", receberImagensDoImovel, (request, response) => {
  response.status(200).json({
    images: request.imagensImovel?.map(({ originalname, ordem, principal }) => ({
      originalname,
      ordem,
      principal,
    })),
  });
});

beforeAll(async () => {
  [JPEG_IMAGE, PNG_IMAGE] = await Promise.all([
    sharp(IMAGE_SOURCE).jpeg().toBuffer(),
    sharp(IMAGE_SOURCE).png().toBuffer(),
  ]);
});

describe("receberImagensDoImovel", () => {
  it("preserves multipart order and marks exactly the selected principal image", async () => {
    const response = await request(app)
      .post("/inspect")
      .field("imovel", JSON.stringify({ titulo: "Imóvel de teste" }))
      .field("fotoPrincipal", "1")
      .attach("fotos", JPEG_IMAGE, {
        filename: "fachada.jpg",
        contentType: "image/jpeg",
      })
      .attach("fotos", PNG_IMAGE, {
        filename: "sala.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      images: [
        { originalname: "fachada.jpg", ordem: 0, principal: false },
        { originalname: "sala.png", ordem: 1, principal: true },
      ],
    });
  });
});
