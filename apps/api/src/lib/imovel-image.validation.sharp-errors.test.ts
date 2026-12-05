import { beforeEach, describe, expect, it, vi } from "vitest";

const sharpMocks = vi.hoisted(() => ({
  create: vi.fn(),
  metadata: vi.fn(),
  stats: vi.fn(),
}));

vi.mock("sharp", () => ({
  default: sharpMocks.create,
}));

import {
  ImovelImageValidationError,
  MAX_IMOVEL_IMAGE_PIXELS,
  validateImovelImages,
} from "./imovel-image.validation.js";

const IMAGE_BUFFER = Buffer.from("image data");
const IMAGE_CANDIDATE = {
  buffer: IMAGE_BUFFER,
  mimetype: "image/jpeg",
  originalname: "image.jpg",
};

function configureSharpPipeline() {
  sharpMocks.create.mockReturnValue({
    metadata: sharpMocks.metadata,
    stats: sharpMocks.stats,
  });
  sharpMocks.metadata.mockResolvedValue({ format: "jpeg" });
  sharpMocks.stats.mockResolvedValue({});
}

describe("validateImovelImages Sharp error handling", () => {
  beforeEach(() => {
    sharpMocks.create.mockReset();
    sharpMocks.metadata.mockReset();
    sharpMocks.stats.mockReset();
    configureSharpPipeline();
  });

  it("uses the same explicit pixel limit for metadata and decoding", async () => {
    await validateImovelImages([IMAGE_CANDIDATE], 0);

    const options = {
      failOn: "warning",
      limitInputPixels: MAX_IMOVEL_IMAGE_PIXELS,
    };

    expect(sharpMocks.create).toHaveBeenNthCalledWith(1, IMAGE_BUFFER, options);
    expect(sharpMocks.create).toHaveBeenNthCalledWith(2, IMAGE_BUFFER, options);
  });

  it.each([
    "pngload_buffer: end of stream",
    "Input buffer has corrupt header: pngload_buffer: invalid IHDR chunk",
  ])(
    "converts recognized decoder errors from metadata into invalid content: %s",
    async (message) => {
      sharpMocks.metadata.mockRejectedValue(new Error(message));

      await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toMatchObject({
        name: "ImovelImageValidationError",
        code: "invalid_content",
      });
      expect(sharpMocks.stats).not.toHaveBeenCalled();
    },
  );

  it("converts Sharp's pixel-limit error into invalid image content", async () => {
    sharpMocks.metadata.mockRejectedValue(new Error("Input image exceeds pixel limit"));

    await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toMatchObject({
      name: "ImovelImageValidationError",
      code: "invalid_content",
    });
  });

  it("propagates unexpected Sharp resource errors", async () => {
    const resourceError = new Error("worker out of memory");
    sharpMocks.metadata.mockRejectedValue(resourceError);

    await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toBe(resourceError);
  });

  it.each([
    "VipsJpeg: premature end of JPEG image",
    "VipsJpeg: premature end of input file",
    "Input buffer has corrupt header: VipsJpeg: premature end of input file",
    "pngload_buffer: not enough data",
    "Input buffer has corrupt header: pngload_buffer: not enough data",
    "pngload_buffer: libspng read error",
    "VipsPng: invalid image data",
  ])(
    "converts recognized decoder errors from stats into invalid content: %s",
    async (message) => {
      sharpMocks.stats.mockRejectedValue(new Error(message));

      await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toMatchObject({
        name: "ImovelImageValidationError",
        code: "invalid_content",
      });
    },
  );

  it("propagates 'not enough data' without the PNG decoder prefix", async () => {
    const decoderError = new Error("not enough data");
    sharpMocks.stats.mockRejectedValue(decoderError);

    await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toBe(decoderError);
  });

  it("propagates resource failures from image statistics", async () => {
    const resourceError = new Error("worker out of memory");
    sharpMocks.stats.mockRejectedValue(resourceError);

    await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toBe(resourceError);
  });

  it("propagates unrecognized Sharp failures instead of classifying them as invalid content", async () => {
    const internalError = new Error("libvips internal failure");
    sharpMocks.stats.mockRejectedValue(internalError);

    await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toBe(internalError);
  });

  it.each([
    "VipsJpeg: invalid internal state",
    "VipsPng: corrupt internal state",
    "VipsWebP: invalid operation",
    "Input buffer has corrupt header: VipsJpeg: invalid internal state",
    "Input buffer has corrupt header: VipsPng: corrupt internal state",
    "webp: unable to parse image",
    "webp2vips: unable to read pixels",
  ])("propagates ambiguous decoder and internal failures: %s", async (message) => {
    const internalError = new Error(message);
    sharpMocks.stats.mockRejectedValue(internalError);

    await expect(validateImovelImages([IMAGE_CANDIDATE], 0)).rejects.toBe(internalError);
  });
});
