import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import {
  ImovelImageValidationError,
  MAX_IMOVEL_IMAGE_SIZE,
  MAX_IMOVEL_IMAGE_PIXELS,
  MAX_IMOVEL_IMAGES,
  validateImovelPhotoSet,
  validateImovelImageFiles,
  validateImovelImages,
  type ImovelImageCandidate,
} from "./imovel-image.validation.js";

const IMAGE_SOURCE = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="red"/></svg>',
);

type TestImageFormat = "jpeg" | "png" | "webp";

let validImages: Record<TestImageFormat, Buffer>;

beforeAll(async () => {
  const [jpeg, png, webp] = await Promise.all([
    sharp(IMAGE_SOURCE).jpeg().toBuffer(),
    sharp(IMAGE_SOURCE).png().toBuffer(),
    sharp(IMAGE_SOURCE).webp().toBuffer(),
  ]);

  validImages = { jpeg, png, webp };
});

function image(
  mimetype: string,
  buffer: Buffer,
  originalname = "image",
): ImovelImageCandidate {
  return { mimetype, buffer, originalname };
}

function jpegWithDimensions(buffer: Buffer, width: number, height: number): Buffer {
  const imageWithUpdatedDimensions = Buffer.from(buffer);
  const startOfFrameMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  let offset = 2;

  while (offset + 9 < imageWithUpdatedDimensions.length) {
    if (imageWithUpdatedDimensions[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = imageWithUpdatedDimensions[offset + 1];

    if (marker === 0xda || marker === 0xd9) {
      break;
    }

    const segmentLength = imageWithUpdatedDimensions.readUInt16BE(offset + 2);

    if (startOfFrameMarkers.has(marker)) {
      imageWithUpdatedDimensions.writeUInt16BE(height, offset + 5);
      imageWithUpdatedDimensions.writeUInt16BE(width, offset + 7);
      return imageWithUpdatedDimensions;
    }

    if (segmentLength < 2) {
      break;
    }

    offset += segmentLength + 2;
  }

  throw new Error("Não foi possível encontrar as dimensões do JPEG de teste.");
}

describe("validateImovelPhotoSet", () => {
  it("accepts one primary photo and a complete unique order", () => {
    expect(() =>
      validateImovelPhotoSet([
        { ordem: 2, principal: false },
        { ordem: 0, principal: true },
        { ordem: 1, principal: false },
      ]),
    ).not.toThrow();
  });

  it("rejects photo sets outside the 1-to-10 limit", () => {
    expect(() => validateImovelPhotoSet([])).toThrow(
      expect.objectContaining({ code: "invalid_count" }),
    );
    expect(() =>
      validateImovelPhotoSet(
        Array.from({ length: MAX_IMOVEL_IMAGES + 1 }, (_, ordem) => ({
          ordem,
          principal: ordem === 0,
        })),
      ),
    ).toThrow(expect.objectContaining({ code: "invalid_count" }));
  });

  it("rejects a photo set without exactly one primary photo", () => {
    expect(() =>
      validateImovelPhotoSet([
        { ordem: 0, principal: false },
        { ordem: 1, principal: false },
      ]),
    ).toThrow(expect.objectContaining({ code: "invalid_primary" }));
    expect(() =>
      validateImovelPhotoSet([
        { ordem: 0, principal: true },
        { ordem: 1, principal: true },
      ]),
    ).toThrow(expect.objectContaining({ code: "invalid_primary" }));
  });

  it("rejects duplicate or non-contiguous order values", () => {
    expect(() =>
      validateImovelPhotoSet([
        { ordem: 0, principal: true },
        { ordem: 0, principal: false },
      ]),
    ).toThrow(expect.objectContaining({ code: "invalid_multipart" }));
    expect(() =>
      validateImovelPhotoSet([
        { ordem: 0, principal: true },
        { ordem: 2, principal: false },
      ]),
    ).toThrow(expect.objectContaining({ code: "invalid_multipart" }));
  });
});

async function expectValidationError(
  files: readonly ImovelImageCandidate[],
  primaryIndex: unknown,
  code: string,
) {
  let caughtError: unknown;

  try {
    await validateImovelImages(files, primaryIndex);
  } catch (error) {
    caughtError = error;
  }

  expect(caughtError).toBeInstanceOf(ImovelImageValidationError);
  expect(caughtError).toMatchObject({ code });
}

describe("validateImovelImages", () => {
  it("accepts up to 20 files for a gallery update without assigning a principal", async () => {
    const files = Array.from({ length: MAX_IMOVEL_IMAGES }, (_, index) =>
      image("image/jpeg", validImages.jpeg, `${index}.jpg`),
    );

    const result = await validateImovelImageFiles(files);

    expect(result).toHaveLength(MAX_IMOVEL_IMAGES);
    expect(result[0]).not.toHaveProperty("ordem");
    expect(result[0]).not.toHaveProperty("principal");
  });

  it.each([
    ["image/jpeg", "jpeg"],
    ["image/jpg", "jpeg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
  ] as const)("accepts decodable %s images", async (mimetype, format) => {
    const buffer = validImages[format];
    const result = await validateImovelImages([image(mimetype, buffer)], 0);

    expect(result).toEqual([
      {
        mimetype,
        buffer,
        originalname: "image",
        ordem: 0,
        principal: true,
      },
    ]);
  });

  it("accepts the maximum number of decodable images and marks their order and principal", async () => {
    const files = Array.from({ length: MAX_IMOVEL_IMAGES }, (_, index) =>
      image("image/jpeg", validImages.jpeg, `${index}.jpg`),
    );

    const result = await validateImovelImages(files, MAX_IMOVEL_IMAGES - 1);

    expect(result).toHaveLength(MAX_IMOVEL_IMAGES);
    expect(result.map(({ ordem }) => ordem)).toEqual(
      Array.from({ length: MAX_IMOVEL_IMAGES }, (_, index) => index),
    );
    expect(result.filter(({ principal }) => principal)).toEqual([result[MAX_IMOVEL_IMAGES - 1]]);
  });

  it("rejects an empty image list", async () => {
    await expectValidationError([], 0, "invalid_count");
  });

  it("rejects more than the maximum number of images", async () => {
    const files = Array.from({ length: MAX_IMOVEL_IMAGES + 1 }, () =>
      image("image/jpeg", validImages.jpeg),
    );

    await expectValidationError(files, 0, "invalid_count");
  });

  it("rejects an empty file", async () => {
    await expectValidationError([image("image/jpeg", Buffer.alloc(0))], 0, "empty");
  });

  it("rejects a file larger than 5 MB before decoding it", async () => {
    const buffer = Buffer.alloc(MAX_IMOVEL_IMAGE_SIZE + 1);

    await expectValidationError([image("image/jpeg", buffer)], 0, "too_large");
  });

  it("rejects a JPEG whose dimensions exceed 40 megapixels", async () => {
    const width = 8_000;
    const height = 5_001;
    const oversizedImage = jpegWithDimensions(validImages.jpeg, width, height);

    expect(width * height).toBeGreaterThan(MAX_IMOVEL_IMAGE_PIXELS);
    expect(oversizedImage.length).toBeLessThan(MAX_IMOVEL_IMAGE_SIZE);
    await expectValidationError([image("image/jpeg", oversizedImage)], 0, "invalid_content");
  });

  it("rejects unsupported MIME types", async () => {
    await expectValidationError([image("image/gif", validImages.jpeg)], 0, "unsupported_type");
  });

  it("classifies Sharp's bare corrupt-header error for a signed PNG as invalid content", async () => {
    const pngSignature = validImages.png.subarray(0, 8);
    const corruptedImage = Buffer.concat([pngSignature, Buffer.from("corrupted image data")]);

    await expectValidationError([image("image/png", corruptedImage)], 0, "invalid_content");
  });

  it("classifies Sharp's bare corrupt-header error for a truncated PNG as invalid content", async () => {
    const truncatedImage = validImages.png.subarray(0, 20);

    await expectValidationError([image("image/png", truncatedImage)], 0, "invalid_content");
  });

  it("rejects image content that does not match the declared MIME type", async () => {
    await expectValidationError([image("image/jpeg", validImages.png)], 0, "invalid_content");
  });

  it.each([undefined, null, -1, 1, 0.5, "-1", "1x", ["0"]])(
    "rejects an invalid principal index: %s",
    async (primaryIndex) => {
      await expectValidationError(
        [image("image/jpeg", validImages.jpeg)],
        primaryIndex,
        "invalid_primary",
      );
    },
  );
});
