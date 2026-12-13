-- 요청 횟수 제한: 같은 IP(또는 이메일·계정)가 정해진 시간 안에 보낸 횟수
CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,           -- 예: login-ip:1.2.3.4, login-email:a@b.c, signup:1.2.3.4
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL       -- 이 시각(초)이 지나면 다시 0부터 센다
);
