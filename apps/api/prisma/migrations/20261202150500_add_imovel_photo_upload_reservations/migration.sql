BEGIN;

CREATE TABLE "imovel_foto_upload_reservations" (
    "id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "imovel_id" UUID NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "reservation_token" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'UPLOADING',
    "lease_expires_at" TIMESTAMP(3) NOT NULL,
    "upload_deadline_at" TIMESTAMP(3) NOT NULL,
    "cancel_requested_at" TIMESTAMP(3),
    "upload_stopped_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "imovel_foto_upload_reservations_pkey"
        PRIMARY KEY ("id"),
    CONSTRAINT "imovel_foto_upload_reservations_status_check"
        CHECK ("status" IN (
            'UPLOADING',
            'CANCEL_REQUESTED',
            'FINALIZING',
            'CLEANUP_PENDING'
        ))
);

CREATE UNIQUE INDEX "imovel_foto_upload_reservations_storage_key_key"
    ON "imovel_foto_upload_reservations" ("storage_key");

CREATE INDEX "imovel_foto_upload_reservations_operation_idx"
    ON "imovel_foto_upload_reservations" ("operation_id");

CREATE INDEX "imovel_foto_upload_reservations_imovel_idx"
    ON "imovel_foto_upload_reservations" ("imovel_id");

CREATE INDEX "imovel_foto_upload_reservations_recovery_idx"
    ON "imovel_foto_upload_reservations" (
        "status",
        "lease_expires_at",
        "upload_deadline_at"
    );

COMMIT;
