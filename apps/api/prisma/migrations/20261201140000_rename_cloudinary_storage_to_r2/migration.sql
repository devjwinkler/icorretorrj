BEGIN;

ALTER TABLE "fotos"
    RENAME COLUMN "cloudinary_public_id" TO "storage_key";

ALTER INDEX "fotos_cloudinary_public_id_key"
    RENAME TO "fotos_storage_key_key";

ALTER TABLE "cloudinary_cleanup_tasks"
    RENAME TO "image_cleanup_tasks";

ALTER TABLE "image_cleanup_tasks"
    RENAME COLUMN "cloudinary_public_id" TO "storage_key";

ALTER TABLE "image_cleanup_tasks"
    RENAME CONSTRAINT "cloudinary_cleanup_tasks_pkey"
    TO "image_cleanup_tasks_pkey";

ALTER INDEX "cloudinary_cleanup_tasks_public_id_key"
    RENAME TO "image_cleanup_tasks_storage_key_key";

ALTER INDEX "cloudinary_cleanup_tasks_imovel_id_idx"
    RENAME TO "image_cleanup_tasks_imovel_id_idx";

ALTER INDEX "cloudinary_cleanup_tasks_queue_idx"
    RENAME TO "image_cleanup_tasks_queue_idx";

COMMIT;
