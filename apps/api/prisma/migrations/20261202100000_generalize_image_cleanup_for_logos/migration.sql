BEGIN;

ALTER TABLE "image_cleanup_tasks"
    ALTER COLUMN "imovel_id" DROP NOT NULL;

ALTER TABLE "image_cleanup_tasks"
    ADD COLUMN "owner_type" VARCHAR(32) NOT NULL DEFAULT 'IMOVEL',
    ADD COLUMN "owner_id" UUID;

UPDATE "image_cleanup_tasks"
SET "owner_id" = "imovel_id"
WHERE "owner_type" = 'IMOVEL'
  AND "owner_id" IS NULL;

ALTER TABLE "image_cleanup_tasks"
    ADD CONSTRAINT "image_cleanup_tasks_owner_type_check"
    CHECK ("owner_type" IN ('IMOVEL', 'LOGOTIPO'));

CREATE INDEX "image_cleanup_tasks_owner_idx"
    ON "image_cleanup_tasks"("owner_type", "owner_id");

CREATE TABLE "logo_upload_reservations" (
    "id" UUID NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "reservation_token" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'UPLOADING',
    "lease_expires_at" TIMESTAMP(3) NOT NULL,
    "upload_deadline_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "logo_upload_reservations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "logo_upload_reservations_status_check"
        CHECK ("status" IN ('UPLOADING', 'FINALIZING', 'CLEANUP_PENDING'))
);

CREATE UNIQUE INDEX "logo_upload_reservations_storage_key_key"
    ON "logo_upload_reservations"("storage_key");

CREATE INDEX "logo_upload_reservations_recovery_idx"
    ON "logo_upload_reservations"(
        "status",
        "lease_expires_at",
        "upload_deadline_at"
    );

COMMIT;
