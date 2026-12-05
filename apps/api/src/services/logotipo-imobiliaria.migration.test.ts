import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  fileURLToPath(
    new URL(
      "../../prisma/migrations/20261202100000_generalize_image_cleanup_for_logos/migration.sql",
      import.meta.url,
    ),
  ),
  "utf8",
);
const schema = readFileSync(
  fileURLToPath(new URL("../../prisma/schema.prisma", import.meta.url)),
  "utf8",
);

describe("logo cleanup migration compatibility", () => {
  it("declares the cleanup owner index in the Prisma schema", () => {
    expect(schema).toContain(
      '@@index([ownerType, ownerId], map: "image_cleanup_tasks_owner_idx")',
    );
    expect(migration).toContain(
      'CREATE INDEX "image_cleanup_tasks_owner_idx"',
    );
  });

  it("preserves existing property cleanup rows and backfills their owner metadata", () => {
    expect(migration).toContain(
      'ALTER COLUMN "imovel_id" DROP NOT NULL',
    );
    expect(migration).toContain(
      'ADD COLUMN "owner_type" VARCHAR(32) NOT NULL DEFAULT \'IMOVEL\'',
    );
    expect(migration).toContain(
      'SET "owner_id" = "imovel_id"',
    );
    expect(migration).toContain(
      'WHERE "owner_type" = \'IMOVEL\'',
    );
  });

  it("adds isolated logo reservations and only supported cleanup owner types", () => {
    expect(migration).toContain(
      'CHECK ("owner_type" IN (\'IMOVEL\', \'LOGOTIPO\'))',
    );
    expect(migration).toContain('CREATE TABLE "logo_upload_reservations"');
    expect(migration).toContain(
      "CHECK (\"status\" IN ('UPLOADING', 'FINALIZING', 'CLEANUP_PENDING'))",
    );
    expect(migration).not.toContain("00000000-0000-0000-0000-000000000000");
  });
});
