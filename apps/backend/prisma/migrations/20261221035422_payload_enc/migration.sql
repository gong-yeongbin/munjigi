-- 받은 웹훅 내용(event·rejected_request·delivery_attempt)을 암호문으로 저장한다(docs/adr/0008).
-- 기존 행은 평문이라 새 타입(bytea 암호문)으로 옮길 수 없으므로 지운다. 진행 중이던 전달도 같이 사라진다.
DELETE FROM "delivery_attempt";
DELETE FROM "delivery";
DELETE FROM "event";
DELETE FROM "rejected_request";

-- AlterTable
ALTER TABLE "delivery_attempt" DROP COLUMN "response_body",
ADD COLUMN     "response_body" BYTEA;

-- AlterTable
ALTER TABLE "event" DROP COLUMN "headers",
ADD COLUMN     "headers" BYTEA NOT NULL,
DROP COLUMN "path",
ADD COLUMN     "path" BYTEA NOT NULL,
DROP COLUMN "query",
ADD COLUMN     "query" BYTEA NOT NULL,
DROP COLUMN "source_ip",
ADD COLUMN     "source_ip" BYTEA;

-- AlterTable
ALTER TABLE "rejected_request" DROP COLUMN "headers",
ADD COLUMN     "headers" BYTEA NOT NULL;
