// 유기동물 소개팅 API (Cloudflare Workers + D1)
// 회원가입·로그인, 입양 관심(보호소가 입양 희망자를 봄), 성격 궁금해요, 보호소 성격 메모, 커뮤니티, 만족도.
// 표 구조는 schema.sql. 비밀번호는 PBKDF2로 해시해서 저장하고, 로그인 토큰은 해시만 저장한다.

import { hit, check, clear, clientIp, TooMany } from './limit.js';

const ALLOWED = ['https://eunbin1332.github.io', 'http://127.0.0.1:5500'];
const SESSION_DAYS = 30;
const PBKDF2_ROUNDS = 100000;
const STATUSES = ['new', 'contacted', 'visited', 'adopted', 'closed'];
const STAGES = ['contacted', 'visited', 'adopted', 'gave_up'];
const KINDS = ['review', 'question', 'free'];
// 횟수 제한 [최대 횟수, 시간(초)]
const LIMITS = {
    loginEmail: [5, 900],       // 한 계정에 비밀번호 5번 틀리면 15분 잠금
    loginIp: [20, 900],         // 한 IP에서 20번 틀리면 15분 잠금 (여러 계정 돌려 보기 막기)
    signup: [5, 3600],          // 한 IP에서 한 시간에 가입 5번
    curious: [30, 600],         // 성격 궁금해요: 한 IP에서 10분에 30번
    write: [20, 600],           // 글·댓글: 한 계정이 10분에 20번
    send: [30, 600]             // 입양 관심·만족도·성격 메모: 한 계정이 10분에 30번
};

// ---------- 응답 ----------
function cors(origin) {
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
}
class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// ---------- 입력 검사 ----------
function text(v, name, min, max) {
    const s = typeof v === 'string' ? v.trim() : '';
    if (s.length < min) fail(400, name + '을(를) 입력해 주세요');
    if (s.length > max) fail(400, name + '은(는) ' + max + '자까지 쓸 수 있어요');
    return s;
}
function optText(v, max) {
    const s = typeof v === 'string' ? v.trim() : '';
    return s ? s.slice(0, max) : null;
}
function jsonText(v, max) {
    const s = JSON.stringify(v === undefined ? null : v);
    if (s.length > max) fail(400, '보낸 내용이 너무 길어요');
    return s;
}
function parse(s) { try { return JSON.parse(s); } catch (e) { return null; } }

// ---------- 비밀번호와 토큰 ----------
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function randomHex(bytes) { const a = new Uint8Array(bytes); crypto.getRandomValues(a); return hex(a); }
async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function hashPassword(password, salt) {
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ROUNDS }, key, 256);
    return hex(bits);
}
// 해시 비교는 길이가 같을 때 모든 글자를 본다
function sameHash(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

// 관리자: 서버 비밀값 ADMIN_EMAILS(쉼표로 구분)에 있는 이메일. 데이터베이스에 따로 저장하지 않는다
function isAdmin(u, env) {
    return !!u && String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean).indexOf(u.email) >= 0;
}
// 닉네임: 2~12자, 한글·영문·숫자·밑줄. 커뮤니티에는 이것만 보인다
function nicknameOf(v) {
    const s = text(v, '닉네임', 2, 12);
    if (!/^[가-힣a-zA-Z0-9_]+$/.test(s)) fail(400, '닉네임은 한글·영문·숫자·밑줄(_)만 쓸 수 있어요');
    return s;
}
async function nicknameFree(env, nick, exceptId) {
    const row = await env.DB.prepare('SELECT id FROM users WHERE nickname = ? COLLATE NOCASE AND id != ?').bind(nick, exceptId || 0).first();
    if (row) fail(409, '이미 쓰는 닉네임이에요');
}
function publicUser(u, env) {
    return {
        id: u.id, email: u.email, name: u.name, nickname: u.nickname, role: u.role, phone: u.phone, shelterKey: u.shelter_key, shelterName: u.shelter_name,
        verified: u.role === 'shelter' ? u.verified : null, admin: isAdmin(u, env)
    };
}

async function newSession(env, userId) {
    const token = randomHex(32);
    const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
    await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, expires).run();
    return token;
}

async function currentUser(request, env) {
    const m = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '');
    if (!m) return null;
    return env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
        .bind(await sha256(m[1]), new Date().toISOString()).first();
}
async function need(request, env, role) {
    const user = await currentUser(request, env);
    if (!user) fail(401, '로그인이 필요해요');
    if (role && user.role !== role) fail(403, role === 'shelter' ? '보호소 계정만 쓸 수 있어요' : '입양 희망자 계정만 쓸 수 있어요');
    return user;
}

// 보호소 기능을 쓰는 사람. 관리자는 ?as=보호소 로 그 보호소 화면을 읽기 전용으로 볼 수 있다
async function shelterUser(request, env, url) {
    const user = await need(request, env);
    const as = url.searchParams.get('as');
    if (as && isAdmin(user, env)) return Object.assign({}, user, { shelter_key: as, verified: 1, viewOnly: true });
    if (user.role !== 'shelter') fail(403, '보호소 계정만 쓸 수 있어요');
    return user;
}
function needVerified(user) {
    if (user.viewOnly) fail(403, '관리자 보기에서는 바꿀 수 없어요');
    if (user.verified !== 1) fail(403, '보호소 확인이 끝난 뒤에 쓸 수 있어요');
}

// ---------- 회원 ----------
async function signup(body, env, ip) {
    await hit(env, 'signup:' + ip, LIMITS.signup[0], LIMITS.signup[1]);
    const email = text(body.email, '이메일', 3, 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, '이메일 형식을 확인해 주세요');
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) fail(400, '비밀번호는 8자 이상으로 정해 주세요');
    if (password.length > 200) fail(400, '비밀번호가 너무 길어요');
    const role = body.role === 'shelter' ? 'shelter' : 'adopter';
    const name = text(body.name, role === 'shelter' ? '담당자 이름' : '이름', 1, 40);
    const nickname = nicknameOf(body.nickname);
    const phone = optText(body.phone, 30);
    let shelterKey = null, shelterName = null;
    if (role === 'shelter') {
        shelterKey = text(body.shelterKey, '보호소', 1, 80);
        shelterName = text(body.shelterName, '보호소 이름', 1, 80);
    }
    const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) fail(409, '이미 가입한 이메일이에요');
    await nicknameFree(env, nickname);
    const salt = randomHex(16);
    const res = await env.DB.prepare('INSERT INTO users (email, pw_hash, pw_salt, role, name, nickname, phone, shelter_key, shelter_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(email, await hashPassword(password, salt), salt, role, name, nickname, phone, shelterKey, shelterName).run();
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(res.meta.last_row_id).first();
    return { token: await newSession(env, user.id), user: publicUser(user, env) };
}

async function login(body, env, ip) {
    const email = text(body.email, '이메일', 3, 120).toLowerCase();
    await check(env, 'login-email:' + email, LIMITS.loginEmail[0]);
    await check(env, 'login-ip:' + ip, LIMITS.loginIp[0]);
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    // 계정이 없어도 같은 시간만큼 계산해서, 응답 시간으로 가입 여부를 알 수 없게 한다
    const hash = await hashPassword(password, user ? user.pw_salt : 'no-such-user');
    if (!user || !sameHash(hash, user.pw_hash)) {
        await hit(env, 'login-email:' + email, 1e9, LIMITS.loginEmail[1]);
        await hit(env, 'login-ip:' + ip, 1e9, LIMITS.loginIp[1]);
        fail(401, '이메일이나 비밀번호가 맞지 않아요');
    }
    await clear(env, 'login-email:' + email);
    return { token: await newSession(env, user.id), user: publicUser(user, env) };
}

// ---------- 입양 관심 ----------
async function sendInterest(body, user, env) {
    const animalId = text(body.animalId, '공고', 1, 40);
    const shelterKey = text(body.shelterKey, '보호소', 1, 80);
    const animal = jsonText(body.animal, 2000);
    const summary = jsonText(body.summary, 4000);
    const message = optText(body.message, 500);
    const share = body.shareContact === false ? 0 : 1;
    await env.DB.prepare(`INSERT INTO interests (user_id, animal_id, shelter_key, animal, summary, message, share_contact) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, animal_id) DO UPDATE SET animal = excluded.animal, summary = excluded.summary, message = excluded.message, share_contact = excluded.share_contact`)
        .bind(user.id, animalId, shelterKey, animal, summary, message, share).run();
    return { ok: true };
}

function interestRow(r, forShelter) {
    const row = { id: r.id, animalId: r.animal_id, animal: parse(r.animal), summary: parse(r.summary), message: r.message, status: r.status, createdAt: r.created_at };
    if (forShelter) {
        row.adopter = { name: r.name };
        // 연락처는 입양 희망자가 동의했을 때만 보호소에 보인다
        if (r.share_contact) { row.adopter.email = r.email; row.adopter.phone = r.phone; }
    }
    return row;
}

// ---------- 보호소 성격 메모 ----------
async function putNote(animalId, body, user, env) {
    if (text(body.shelterKey, '보호소', 1, 80) !== user.shelter_key) fail(403, '우리 보호소 공고에만 쓸 수 있어요');
    const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim().slice(0, 20)).slice(0, 10) : [];
    const memo = optText(body.memo, 300);
    if (!tags.length && !memo) {
        await env.DB.prepare('DELETE FROM notes WHERE animal_id = ? AND shelter_key = ?').bind(animalId, user.shelter_key).run();
        return { ok: true, deleted: true };
    }
    const prev = await env.DB.prepare('SELECT shelter_key FROM notes WHERE animal_id = ?').bind(animalId).first();
    if (prev && prev.shelter_key !== user.shelter_key) fail(403, '다른 보호소가 쓴 메모예요');
    await env.DB.prepare(`INSERT INTO notes (animal_id, shelter_key, user_id, tags, memo, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT (animal_id) DO UPDATE SET tags = excluded.tags, memo = excluded.memo, user_id = excluded.user_id, updated_at = excluded.updated_at`)
        .bind(animalId, user.shelter_key, user.id, JSON.stringify(tags), memo).run();
    return { ok: true };
}

// ---------- 만족도 ----------
async function saveSurvey(body, user, env) {
    const animalId = text(body.animalId, '공고', 1, 40);
    if (STAGES.indexOf(body.stage) < 0) fail(400, '어디까지 진행했는지 골라 주세요');
    const sat = Number(body.satisfaction);
    if (!(sat >= 1 && sat <= 5 && Math.round(sat) === sat)) fail(400, '만족도를 1~5 중에서 골라 주세요');
    const score = Number.isFinite(body.matchScore) ? Math.max(0, Math.min(100, Math.round(body.matchScore))) : null;
    await env.DB.prepare(`INSERT INTO surveys (user_id, animal_id, stage, satisfaction, match_score, parts, off_item, comment) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, animal_id) DO UPDATE SET stage = excluded.stage, satisfaction = excluded.satisfaction, match_score = excluded.match_score,
        parts = excluded.parts, off_item = excluded.off_item, comment = excluded.comment, created_at = datetime('now')`)
        .bind(user.id, animalId, body.stage, sat, score, jsonText(body.parts || null, 2000), optText(body.offItem, 20), optText(body.comment, 500)).run();
    return { ok: true };
}

// 매칭 점수 구간별 평균 만족도: 점수가 높을수록 만족도도 높은지 본다 (개인 정보는 내보내지 않는다)
async function surveySummary(env) {
    const rows = (await env.DB.prepare('SELECT match_score, satisfaction, off_item, stage FROM surveys').all()).results;
    const bands = [['80~100', 80, 101], ['60~79', 60, 80], ['0~59', 0, 60]].map(([label, lo, hi]) => {
        const xs = rows.filter((r) => r.match_score !== null && r.match_score >= lo && r.match_score < hi);
        return { band: label, n: xs.length, avg: xs.length ? Math.round(xs.reduce((s, r) => s + r.satisfaction, 0) / xs.length * 10) / 10 : null };
    });
    const off = {};
    rows.forEach((r) => { if (r.off_item) off[r.off_item] = (off[r.off_item] || 0) + 1; });
    return {
        count: rows.length,
        avg: rows.length ? Math.round(rows.reduce((s, r) => s + r.satisfaction, 0) / rows.length * 10) / 10 : null,
        adopted: rows.filter((r) => r.stage === 'adopted').length,
        bands: bands,
        offItems: Object.keys(off).map((k) => ({ item: k, n: off[k] })).sort((a, b) => b.n - a.n)
    };
}

// ---------- 커뮤니티 ----------
async function listPosts(url, env) {
    const kind = url.searchParams.get('kind');
    const sql = 'SELECT p.id, p.kind, p.title, substr(p.body, 1, 120) AS preview, p.created_at, u.nickname, u.role, u.shelter_name, ' +
        '(SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments FROM posts p JOIN users u ON u.id = p.user_id ' +
        (KINDS.indexOf(kind) >= 0 ? 'WHERE p.kind = ? ' : '') + 'ORDER BY p.id DESC LIMIT 50';
    const st = env.DB.prepare(sql);
    const rows = (await (KINDS.indexOf(kind) >= 0 ? st.bind(kind) : st).all()).results;
    return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, preview: r.preview, createdAt: r.created_at, comments: r.comments, author: authorOf(r) }));
}
// 커뮤니티에는 실명 대신 닉네임만 (보호소 계정은 보호소 이름을 함께)
function authorOf(r) { const n = r.nickname || '회원'; return r.role === 'shelter' ? (r.shelter_name || '보호소') + ' · ' + n : n; }

async function getPost(id, env) {
    const p = await env.DB.prepare('SELECT p.*, u.nickname, u.role, u.shelter_name FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?').bind(id).first();
    if (!p) fail(404, '글이 없어요');
    const cs = (await env.DB.prepare('SELECT c.id, c.body, c.created_at, c.user_id, u.nickname, u.role, u.shelter_name FROM comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.id').bind(id).all()).results;
    return {
        id: p.id, kind: p.kind, title: p.title, body: p.body, createdAt: p.created_at, userId: p.user_id, author: authorOf(p),
        comments: cs.map((c) => ({ id: c.id, body: c.body, createdAt: c.created_at, userId: c.user_id, author: authorOf(c) }))
    };
}

// ---------- 길 찾기 ----------
async function route(request, env, url) {
    const path = url.pathname.replace(/\/+$/, '');
    const method = request.method;
    // 본문이 없는 요청(로그아웃 등)은 빈 객체로 본다
    let body = {};
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
        const raw = await request.text();
        if (raw) { try { body = JSON.parse(raw); } catch (e) { fail(400, '형식 오류'); } }
        if (!body || typeof body !== 'object') fail(400, '형식 오류');
    }
    let m;
    const ip = clientIp(request);
    // 글·관심 같은 쓰기는 계정마다 센다
    const limited = async (role, kind) => { const u = await need(request, env, role); await hit(env, kind + ':' + u.id, LIMITS[kind][0], LIMITS[kind][1]); return u; };

    if (path === '/api/signup' && method === 'POST') return signup(body, env, ip);
    if (path === '/api/login' && method === 'POST') return login(body, env, ip);
    if (path === '/api/logout' && method === 'POST') {
        const auth = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '');
        if (auth) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(auth[1])).run();
        return { ok: true };
    }
    if (path === '/api/me' && method === 'GET') return { user: publicUser(await need(request, env), env) };
    // 마이페이지: 이름·연락처 바꾸기
    if (path === '/api/me' && method === 'PATCH') {
        const user = await need(request, env);
        const name = body.name === undefined ? user.name : text(body.name, '이름', 1, 40);
        const phone = body.phone === undefined ? user.phone : optText(body.phone, 30);
        let nickname = user.nickname;
        if (body.nickname !== undefined) { nickname = nicknameOf(body.nickname); await nicknameFree(env, nickname, user.id); }
        await env.DB.prepare('UPDATE users SET name = ?, nickname = ?, phone = ? WHERE id = ?').bind(name, nickname, phone, user.id).run();
        return { user: publicUser(await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first(), env) };
    }
    // 회원탈퇴: 비밀번호를 한 번 더 확인하고, 계정과 그 계정이 남긴 것(입양 관심·글·댓글·만족도·성격 메모·로그인)을 모두 지운다
    if (path === '/api/me' && method === 'DELETE') {
        const user = await need(request, env);
        await check(env, 'login-email:' + user.email, LIMITS.loginEmail[0]);
        const hash = await hashPassword(typeof body.password === 'string' ? body.password : '', user.pw_salt);
        // 401은 '로그인이 풀림'으로 쓰이므로, 비밀번호 확인 실패는 400으로 알린다
        if (!sameHash(hash, user.pw_hash)) { await hit(env, 'login-email:' + user.email, 1e9, LIMITS.loginEmail[1]); fail(400, '비밀번호가 맞지 않아요'); }
        await env.DB.batch([
            env.DB.prepare('DELETE FROM notes WHERE user_id = ?').bind(user.id),
            env.DB.prepare('DELETE FROM comments WHERE user_id = ?').bind(user.id),
            env.DB.prepare('DELETE FROM comments WHERE post_id IN (SELECT id FROM posts WHERE user_id = ?)').bind(user.id),
            env.DB.prepare('DELETE FROM posts WHERE user_id = ?').bind(user.id),
            env.DB.prepare('DELETE FROM interests WHERE user_id = ?').bind(user.id),
            env.DB.prepare('DELETE FROM surveys WHERE user_id = ?').bind(user.id),
            env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
            env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id)
        ]);
        return { ok: true };
    }

    // 입양 희망자
    if (path === '/api/interests' && method === 'POST') return sendInterest(body, await limited('adopter', 'send'), env);
    if (path === '/api/interests/mine' && method === 'GET') {
        const user = await need(request, env, 'adopter');
        return (await env.DB.prepare('SELECT * FROM interests WHERE user_id = ? ORDER BY id DESC').bind(user.id).all()).results.map((r) => interestRow(r, false));
    }
    if ((m = /^\/api\/interests\/(\d+)$/.exec(path)) && method === 'DELETE') {
        const user = await need(request, env, 'adopter');
        await env.DB.prepare('DELETE FROM interests WHERE id = ? AND user_id = ?').bind(+m[1], user.id).run();
        return { ok: true };
    }

    // 보호소
    if (path === '/api/shelter/interests' && method === 'GET') {
        const user = await shelterUser(request, env, url);
        // 확인 전 보호소는 입양 희망자의 이름·연락처를 볼 수 없고 건수만 안다 (가짜 계정이 개인정보를 받아 가지 못하게)
        if (user.verified !== 1) {
            const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM interests WHERE shelter_key = ?').bind(user.shelter_key).first();
            return { verified: user.verified, count: c.n, items: [] };
        }
        const items = (await env.DB.prepare('SELECT i.*, u.name, u.email, u.phone FROM interests i JOIN users u ON u.id = i.user_id WHERE i.shelter_key = ? ORDER BY i.id DESC')
            .bind(user.shelter_key).all()).results.map((r) => interestRow(r, true));
        return { verified: 1, count: items.length, items: items, viewOnly: !!user.viewOnly };
    }
    if ((m = /^\/api\/shelter\/interests\/(\d+)$/.exec(path)) && method === 'PATCH') {
        const user = await shelterUser(request, env, url);
        needVerified(user);
        if (STATUSES.indexOf(body.status) < 0) fail(400, '상태 값이 올바르지 않아요');
        const res = await env.DB.prepare('UPDATE interests SET status = ? WHERE id = ? AND shelter_key = ?').bind(body.status, +m[1], user.shelter_key).run();
        if (!res.meta.changes) fail(404, '우리 보호소 신청이 아니에요');
        return { ok: true };
    }
    if (path === '/api/shelter/curious' && method === 'GET') {
        const user = await shelterUser(request, env, url);
        return (await env.DB.prepare('SELECT animal_id, MAX(animal) AS animal, COUNT(*) AS n, MAX(created_at) AS last FROM curious WHERE shelter_key = ? GROUP BY animal_id ORDER BY n DESC, last DESC')
            .bind(user.shelter_key).all()).results.map((r) => ({ animalId: r.animal_id, animal: parse(r.animal), count: r.n, last: r.last }));
    }
    if ((m = /^\/api\/shelter\/notes\/([^/]{1,40})$/.exec(path)) && method === 'PUT') {
        const user = await shelterUser(request, env, url);
        if (user.viewOnly) fail(403, '관리자 보기에서는 바꿀 수 없어요');
        await hit(env, 'send:' + user.id, LIMITS.send[0], LIMITS.send[1]);
        return putNote(decodeURIComponent(m[1]), body, user, env);
    }

    // 누구나: 성격 궁금해요 요청, 보호소 성격 메모 읽기
    if (path === '/api/curious' && method === 'POST') {
        await hit(env, 'curious:' + ip, LIMITS.curious[0], LIMITS.curious[1]);
        const clientId = text(body.clientId, 'clientId', 8, 64);
        await env.DB.prepare('INSERT OR IGNORE INTO curious (animal_id, shelter_key, client_id, animal) VALUES (?, ?, ?, ?)')
            .bind(text(body.animalId, '공고', 1, 40), text(body.shelterKey, '보호소', 1, 80), clientId, jsonText(body.animal, 2000)).run();
        return { ok: true };
    }
    if (path === '/api/notes' && method === 'GET') {
        // ids가 없으면 최근 메모 전부 (공고 1,000건에 한 번에 붙이려고)
        const ids = (url.searchParams.get('ids') || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200);
        const base = 'SELECT n.animal_id, n.tags, n.memo, n.updated_at, u.shelter_name FROM notes n JOIN users u ON u.id = n.user_id WHERE u.verified = 1 ';
        const rows = (await (ids.length ?
            env.DB.prepare(base + 'AND n.animal_id IN (' + ids.map(() => '?').join(',') + ')').bind(...ids) :
            env.DB.prepare(base + 'ORDER BY n.updated_at DESC LIMIT 1000')).all()).results;
        return rows.map((r) => ({ animalId: r.animal_id, tags: parse(r.tags) || [], memo: r.memo, shelterName: r.shelter_name, updatedAt: r.updated_at }));
    }

    // 관리자: 보호소 계정 확인 (공공데이터의 보호소 대표 전화로 담당자를 확인한 뒤 승인)
    if (path === '/api/admin/shelters' && method === 'GET') {
        const user = await need(request, env);
        if (!isAdmin(user, env)) fail(403, '관리자만 볼 수 있어요');
        return (await env.DB.prepare("SELECT id, email, name, nickname, phone, shelter_key, shelter_name, verified, verified_at, verify_note, created_at FROM users WHERE role = 'shelter' ORDER BY verified ASC, id DESC").all()).results
            .map((u) => ({ id: u.id, email: u.email, name: u.name, nickname: u.nickname, phone: u.phone, shelterKey: u.shelter_key, shelterName: u.shelter_name, verified: u.verified, verifiedAt: u.verified_at, note: u.verify_note, createdAt: u.created_at }));
    }
    if ((m = /^\/api\/admin\/shelters\/(\d+)$/.exec(path)) && method === 'POST') {
        const user = await need(request, env);
        if (!isAdmin(user, env)) fail(403, '관리자만 할 수 있어요');
        const to = { approve: 1, reject: -1, reset: 0 }[body.action];
        if (to === undefined) fail(400, '승인, 거절, 대기 중에서 골라 주세요');
        const note = optText(body.note, 200);
        if (to === 1 && !note) fail(400, '어떻게 확인했는지 적어 주세요 (예: 대표번호로 통화)');
        const res = await env.DB.prepare("UPDATE users SET verified = ?, verified_at = datetime('now'), verify_note = ? WHERE id = ? AND role = 'shelter'").bind(to, note, +m[1]).run();
        if (!res.meta.changes) fail(404, '보호소 계정이 아니에요');
        return { ok: true };
    }

    // 커뮤니티
    if (path === '/api/posts' && method === 'GET') return listPosts(url, env);
    if (path === '/api/posts' && method === 'POST') {
        const user = await limited(null, 'write');
        if (KINDS.indexOf(body.kind) < 0) fail(400, '글 종류를 골라 주세요');
        const res = await env.DB.prepare('INSERT INTO posts (user_id, kind, title, body) VALUES (?, ?, ?, ?)')
            .bind(user.id, body.kind, text(body.title, '제목', 1, 80), text(body.body, '내용', 1, 3000)).run();
        return { id: res.meta.last_row_id };
    }
    if ((m = /^\/api\/posts\/(\d+)$/.exec(path)) && method === 'GET') return getPost(+m[1], env);
    if ((m = /^\/api\/posts\/(\d+)$/.exec(path)) && method === 'DELETE') {
        const user = await need(request, env);
        const res = await env.DB.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').bind(+m[1], user.id).run();
        if (!res.meta.changes) fail(403, '내가 쓴 글만 지울 수 있어요');
        return { ok: true };
    }
    if ((m = /^\/api\/posts\/(\d+)\/comments$/.exec(path)) && method === 'POST') {
        const user = await limited(null, 'write');
        const post = await env.DB.prepare('SELECT id FROM posts WHERE id = ?').bind(+m[1]).first();
        if (!post) fail(404, '글이 없어요');
        await env.DB.prepare('INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, ?)').bind(+m[1], user.id, text(body.body, '댓글', 1, 1000)).run();
        return { ok: true };
    }
    if ((m = /^\/api\/comments\/(\d+)$/.exec(path)) && method === 'DELETE') {
        const user = await need(request, env);
        const res = await env.DB.prepare('DELETE FROM comments WHERE id = ? AND user_id = ?').bind(+m[1], user.id).run();
        if (!res.meta.changes) fail(403, '내가 쓴 댓글만 지울 수 있어요');
        return { ok: true };
    }

    // 만족도
    if (path === '/api/surveys' && method === 'POST') return saveSurvey(body, await limited('adopter', 'send'), env);
    if (path === '/api/surveys/mine' && method === 'GET') {
        const user = await need(request, env, 'adopter');
        return (await env.DB.prepare('SELECT animal_id, stage, satisfaction, match_score, off_item, comment, created_at FROM surveys WHERE user_id = ?').bind(user.id).all()).results
            .map((r) => ({ animalId: r.animal_id, stage: r.stage, satisfaction: r.satisfaction, matchScore: r.match_score, offItem: r.off_item, comment: r.comment, createdAt: r.created_at }));
    }
    if (path === '/api/surveys/summary' && method === 'GET') return surveySummary(env);

    fail(404, '없는 주소예요');
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        if (ALLOWED.indexOf(origin) < 0) return new Response('forbidden', { status: 403 });
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
        const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors(origin));
        try {
            const out = await route(request, env, new URL(request.url));
            return new Response(JSON.stringify(out), { status: 200, headers: headers });
        } catch (e) {
            const status = e instanceof HttpError || e instanceof TooMany ? e.status : 500;
            if (status === 500) console.error(e && e.stack || e);
            return new Response(JSON.stringify({ error: status === 500 ? '서버 오류가 났어요' : e.message }), { status: status, headers: headers });
        }
    }
};
