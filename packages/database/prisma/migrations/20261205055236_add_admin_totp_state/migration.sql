-- AlterTable
ALTER TABLE "admin_users" ADD COLUMN     "totp_last_used_step" INTEGER,
ADD COLUMN     "totp_pending_secret_encrypted" TEXT;
