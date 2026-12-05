import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import {
  LogotipoImageValidationError,
  MAX_LOGOTIPO_IMAGE_DIMENSION,
  MAX_LOGOTIPO_IMAGE_SIZE,
  MIN_LOGOTIPO_IMAGE_DIMENSION,
  validateAndNormalizeLogotipo,
  type LogotipoImageCandidate,
} from "./logotipo-imobiliaria.validation.js";

type TestImageFormat = "jpeg" | "png" | "webp";

let images: Record<TestImageFormat, Buffer>;

beforeAll(async () => {
  const source = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="red"/></svg>',
  );
  const [jpeg, png, webp] = await Promise.all([
    sharp(source).jpeg().toBuffer(),
    sharp(source).png().toBuffer(),
    sharp(source).webp().toBuffer(),
  ]);
  images = { jpeg, png, webp };
});

function candidate(mimetype: string, buffer: Buffer): LogotipoImageCandidate {
  return { mimetype, buffer };
}

async function expectValidationError(
  file: LogotipoImageCandidate,
  code: string,
) {
  await expect(validateAndNormalizeLogotipo(file)).rejects.toMatchObject({
    name: "LogotipoImageValidationError",
    code,
  });
}

async function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
}

describe("validateAndNormalizeLogotipo", () => {
  it.each([
    ["image/jpeg", "jpeg"],
    ["image/jpg", "jpeg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
  ] as const)("accepts and normalizes %s content", async (mimetype, format) => {
    const result = await validateAndNormalizeLogotipo(
      candidate(mimetype, images[format]),
    );

    expect(result).toMatchObject({
      mimetype: "image/webp",
      format: "webp",
      width: 160,
      height: 80,
    });
    await expect(sharp(result.buffer).metadata()).resolves.toMatchObject({
      format: "webp",
      width: 160,
      height: 80,
    });
  });

  it("preserves transparency when normalizing a PNG", async () => {
    const transparentPng = await makePng(96, 64);
    const result = await validateAndNormalizeLogotipo(
      candidate("image/png", transparentPng),
    );

    await expect(sharp(result.buffer).metadata()).resolves.toMatchObject({
      format: "webp",
      hasAlpha: true,
    });
  });

  it("resizes large images proportionally without enlarging small images", async () => {
    const largeImage = await sharp({
      create: {
        width: 2_048,
        height: 1_024,
        channels: 3,
        background: "blue",
      },
    })
      .png()
      .toBuffer();
    const result = await validateAndNormalizeLogotipo(
      candidate("image/png", largeImage),
    );

    expect(result).toMatchObject({ width: 1_024, height: 512 });
  });

  it("rejects an empty buffer", async () => {
    await expectValidationError(candidate("image/png", Buffer.alloc(0)), "empty");
  });

  it("rejects files larger than the maximum before decoding", async () => {
    const oversized = Buffer.alloc(MAX_LOGOTIPO_IMAGE_SIZE + 1);
    await expectValidationError(
      candidate("image/png", oversized),
      "too_large",
    );
  });

  it("rejects unsupported MIME types", async () => {
    await expectValidationError(
      candidate("image/gif", images.png),
      "unsupported_type",
    );
  });

  it("rejects content whose detected format differs from the declared MIME", async () => {
    await expectValidationError(
      candidate("image/jpeg", images.png),
      "invalid_content",
    );
  });

  it("rejects corrupt image content", async () => {
    await expectValidationError(
      candidate("image/png", Buffer.from("not an image")),
      "invalid_content",
    );
  });

  it("rejects dimensions below the minimum", async () => {
    const smallImage = await makePng(
      MIN_LOGOTIPO_IMAGE_DIMENSION - 1,
      MIN_LOGOTIPO_IMAGE_DIMENSION,
    );
    await expectValidationError(
      candidate("image/png", smallImage),
      "dimensions_too_small",
    );
  });

  it("rejects a side larger than the maximum", async () => {
    const wideImage = await makePng(MAX_LOGOTIPO_IMAGE_DIMENSION + 1, 64);
    await expectValidationError(
      candidate("image/png", wideImage),
      "dimensions_too_large",
    );
  });
});
