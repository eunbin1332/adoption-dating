-- 관리자를 이메일 목록(ADMIN_EMAILS)이 아니라 계정의 표시로 정한다.
-- 이메일 목록 방식은 목록에 있지만 아직 가입 안 된 이메일로 남이 먼저 가입하면 관리자가 되는 위험이 있었다.
-- 관리자 추가는 D1 콘솔에서: UPDATE users SET is_admin = 1 WHERE email = '이메일';
ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
