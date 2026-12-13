// 요청 횟수 제한 (API 서버와 AI 서버가 같이 쓴다)
// Origin 헤더는 브라우저 밖에서 얼마든지 꾸밀 수 있어서 방어가 되지 않는다. 그래서 IP·이메일·계정마다 횟수를 센다.
export class TooMany extends Error {
    constructor(seconds) {
        const min = Math.max(1, Math.ceil(seconds / 60));
        super('요청이 너무 많아요. ' + min + '분 뒤에 다시 해 주세요');
        this.status = 429;
    }
}
const now = () => Math.floor(Date.now() / 1000);
export function clientIp(request) { return request.headers.get('CF-Connecting-IP') || 'unknown'; }

// 한 번 세고, max를 넘으면 막는다
export async function hit(env, key, max, windowSec) {
    const t = now();
    const row = await env.DB.prepare(`INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
        ON CONFLICT (key) DO UPDATE SET
            count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
            reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END
        RETURNING count, reset_at`).bind(key, t + windowSec, t, t).first();
    // 가끔 지난 기록을 지운다
    if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM rate_limits WHERE reset_at < ?').bind(t - 86400).run();
    if (row.count > max) throw new TooMany(row.reset_at - t);
}
// 세지 않고 이미 막혀 있는지만 본다 (로그인 실패처럼 실패할 때만 셀 때)
export async function check(env, key, max) {
    const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?').bind(key).first();
    const t = now();
    if (row && row.reset_at > t && row.count >= max) throw new TooMany(row.reset_at - t);
}
export async function clear(env, key) { await env.DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run(); }
