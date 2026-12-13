-- 유기동물 소개팅 데이터베이스 (Cloudflare D1, SQLite)
-- 적용: npx wrangler d1 execute adoption-dating-db --remote --file=schema.sql

-- 회원: 입양 희망자(adopter)와 보호소(shelter)
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    pw_hash TEXT NOT NULL,          -- PBKDF2-SHA256, 비밀번호 원문은 저장하지 않는다
    pw_salt TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('adopter', 'shelter')),
    name TEXT NOT NULL,             -- 실명: 입양 관심을 받은 보호소에만 보인다
    nickname TEXT,                  -- 커뮤니티에 보이는 이름 (같은 이름은 한 사람만, migrate-002)
    phone TEXT,
    shelter_key TEXT,               -- 보호소 계정: 공고의 보호소 번호(careRegNo), 샘플은 보호소 이름
    shelter_name TEXT,
    verified INTEGER NOT NULL DEFAULT 0, -- 보호소: 0 확인 대기, 1 승인, -1 거절 (관리자가 대표 전화로 확인)
    verified_at TEXT,
    verify_note TEXT,
    is_admin INTEGER NOT NULL DEFAULT 0, -- 관리자 표시 (D1 콘솔에서만 켠다, migrate-004)
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 로그인 상태: 토큰 원문은 브라우저에만, 여기에는 해시만
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);

-- 입양 관심: 좋아요한 아이의 보호소에 입양 희망자가 보내는 신청 (동의한 내용만 보호소가 본다)
CREATE TABLE IF NOT EXISTS interests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    animal_id TEXT NOT NULL,
    shelter_key TEXT NOT NULL,
    animal TEXT NOT NULL,           -- JSON: 품종·나이·사진 등 공고 요약
    summary TEXT NOT NULL,          -- JSON: 매칭 점수, 준비 확인 답, 생활 정보
    message TEXT,
    share_contact INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'visited', 'adopted', 'closed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, animal_id)
);

-- 성격 궁금해요: 성격 정보가 없는 아이에 대한 요청 (누가 눌렀는지는 보호소에 보이지 않는다)
CREATE TABLE IF NOT EXISTS curious (
    animal_id TEXT NOT NULL,
    shelter_key TEXT NOT NULL,
    client_id TEXT NOT NULL,        -- 같은 사람이 여러 번 누른 것을 한 번으로 센다
    animal TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (animal_id, client_id)
);

-- 보호소 담당자가 직접 적은 성격 (카드에 "보호소 작성"으로 가장 먼저 보인다)
CREATE TABLE IF NOT EXISTS notes (
    animal_id TEXT PRIMARY KEY,
    shelter_key TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    tags TEXT NOT NULL,             -- JSON 배열: 성격 태그
    memo TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 커뮤니티: 입양 후기, 질문, 자유
CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('review', 'question', 'free')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 만족도: 매칭 점수가 실제로 잘 맞는 짝을 찾는지 검증하는 데 쓴다
CREATE TABLE IF NOT EXISTS surveys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    animal_id TEXT NOT NULL,
    stage TEXT NOT NULL CHECK (stage IN ('contacted', 'visited', 'adopted', 'gave_up')),
    satisfaction INTEGER NOT NULL CHECK (satisfaction BETWEEN 1 AND 5),
    match_score INTEGER,
    parts TEXT,                     -- JSON: 그때의 항목별 점수
    off_item TEXT,                  -- 실제와 가장 달랐던 항목 (없으면 NULL)
    comment TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, animal_id)
);

CREATE INDEX IF NOT EXISTS idx_interests_shelter ON interests(shelter_key, created_at);
CREATE INDEX IF NOT EXISTS idx_curious_shelter ON curious(shelter_key);
CREATE INDEX IF NOT EXISTS idx_posts_kind ON posts(kind, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname ON users (nickname COLLATE NOCASE);

-- 요청 횟수 제한: 같은 IP(또는 이메일·계정)가 정해진 시간 안에 보낸 횟수
CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
);
