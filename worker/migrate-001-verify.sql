-- 보호소 확인 절차: 관리자가 공공데이터의 보호소 대표 전화로 담당자를 확인한 뒤 승인한다
-- 적용: npx wrangler d1 execute adoption-dating-db --remote --file=migrate-001-verify.sql -c wrangler.api.toml
ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;   -- 보호소: 0 확인 대기, 1 승인, -1 거절
ALTER TABLE users ADD COLUMN verified_at TEXT;
ALTER TABLE users ADD COLUMN verify_note TEXT;                       -- 예: "051-xxx 대표번호로 통화, 팀장 확인"
