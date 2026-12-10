-- 닉네임: 커뮤니티에는 닉네임만 보이고, 실명(name)은 입양 관심을 받은 보호소에만 보인다
-- 적용: npx wrangler d1 execute adoption-dating-db --remote --file=migrate-002-nickname.sql -c wrangler.api.toml
ALTER TABLE users ADD COLUMN nickname TEXT;
UPDATE users SET nickname = '회원' || id WHERE nickname IS NULL;
-- 같은 닉네임(대소문자 무시)은 한 사람만
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname ON users (nickname COLLATE NOCASE);
