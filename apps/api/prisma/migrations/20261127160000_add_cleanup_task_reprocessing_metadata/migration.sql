BEGIN;

ALTER TABLE "cloudinary_cleanup_tasks"
    ADD COLUMN "total_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "rearm_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "last_rearmed_at" TIMESTAMP(3);

UPDATE "cloudinary_cleanup_tasks"
SET "total_attempts" = "tentativas";

COMMIT;
