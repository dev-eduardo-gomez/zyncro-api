-- CreateEnum
CREATE TYPE "CollectionRunTrigger" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "CollectionRunStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReminderRange" AS ENUM ('T_MINUS_5', 'T_MINUS_2', 'T_0', 'T_PLUS_3', 'T_PLUS_7');

-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('EMAIL');

-- CreateTable
CREATE TABLE "collection_runs" (
    "id" UUID NOT NULL,
    "trigger" "CollectionRunTrigger" NOT NULL,
    "status" "CollectionRunStatus" NOT NULL DEFAULT 'RUNNING',
    "running_lock" BOOLEAN DEFAULT true,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "invoices_checked" INTEGER,
    "marked_overdue" INTEGER,
    "reminders_queued" INTEGER,

    CONSTRAINT "collection_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "collection_run_id" UUID NOT NULL,
    "range" "ReminderRange" NOT NULL,
    "channel" "ReminderChannel" NOT NULL,
    "queued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "collection_runs_running_lock_key" ON "collection_runs"("running_lock");

-- CreateIndex
CREATE INDEX "reminders_collection_run_id_idx" ON "reminders"("collection_run_id");

-- CreateIndex
CREATE UNIQUE INDEX "reminders_invoice_id_range_key" ON "reminders"("invoice_id", "range");

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_collection_run_id_fkey" FOREIGN KEY ("collection_run_id") REFERENCES "collection_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
