CREATE TABLE "cloudinary_cleanup_tasks" (
    "id" UUID NOT NULL,
    "imovel_id" UUID NOT NULL,
    "cloudinary_public_id" VARCHAR(255) NOT NULL,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_attempt_at" TIMESTAMP(3),
    "lease_token" UUID,
    "lease_expires_at" TIMESTAMP(3),
    "dead_lettered_at" TIMESTAMP(3),
    "last_error_code" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cloudinary_cleanup_tasks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cloudinary_cleanup_tasks_public_id_key"
    ON "cloudinary_cleanup_tasks"("cloudinary_public_id");

CREATE INDEX "cloudinary_cleanup_tasks_imovel_id_idx"
    ON "cloudinary_cleanup_tasks"("imovel_id");

CREATE INDEX "cloudinary_cleanup_tasks_queue_idx"
    ON "cloudinary_cleanup_tasks"(
        "dead_lettered_at",
        "next_attempt_at",
        "lease_expires_at",
        "created_at"
    );
