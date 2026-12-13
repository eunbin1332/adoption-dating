// AI 자기소개 중계 서버 (Cloudflare Workers)
// 브라우저에 Gemini 키를 두지 않기 위해, 키는 이 서버의 비밀값(GEMINI_KEY)에만 둔다.
// 아무 질문이나 받지 않도록 공고 항목만 받아서, 사이트와 같은 aiPrompt로 질문을 직접 만든다.
import ai from '../js/ai.js';
import { hit, clientIp, TooMany } from './limit.js';

// 한 IP가 10분에 AI 소개를 받을 수 있는 횟수 (Gemini 사용량을 다 써 버리지 못하게)
const AI_LIMIT = [40, 600];

const ALLOWED = ['https://eunbin1332.github.io', 'http://127.0.0.1:5500'];
// 가끔 응답 없이 오래 걸리는 경우가 있어, 모델마다 8초만 기다리고 빠른 모델을 한 번 더 시도한다
const MODELS = ['gemini-flash-lite-latest', 'gemini-flash-lite-latest', 'gemini-3.8-flash'];
const WAIT_MS = 8000;

function corsHeaders(origin) {
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
}

function reply(body, status, origin) {
    return new Response(JSON.stringify(body), {
        status: status,
        headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, corsHeaders(origin))
    });
}

// 공고 항목만 꺼내고 길이를 제한한다
function petFrom(body) {
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const num = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 && v < 200 ? v : null);
    return {
        species: text(body.species, 10),
        kindName: text(body.kindName, 40),
        age: num(body.age),
        kg: num(body.kg),
        sex: text(body.sex, 10),
        specialMark: text(body.specialMark, 300)
    };
}

async function askGemini(prompt, key, why) {
    for (const model of MODELS) {
        try {
            const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                signal: AbortSignal.timeout(WAIT_MS),
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }],
                    generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
                })
            });
            if (!res.ok) { why.push(model + " " + res.status + " " + ((await res.text()).match(/"message": "([^"]{0,80})/) || [])[1]); continue; }
            const json = await res.json();
            // 생각 과정 조각이 섞여 올 수 있어, 글이 있는 조각을 찾아 쓴다
            const c = (json.candidates || [])[0] || {};
            const part = ((c.content && c.content.parts) || []).find(p => p.text && !p.thought);
            if (part) return part.text;
            why.push(model + ' 빈 응답 ' + (c.finishReason || ''));
        } catch (e) { why.push(model + ' ' + e.name + ' ' + String(e.message).slice(0, 80)); }
    }
    return null;
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        if (ALLOWED.indexOf(origin) < 0) return new Response('forbidden', { status: 403 });
        // 브라우저의 사전 확인 요청: 204는 본문 없이 보내야 한다
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
        if (request.method !== 'POST') return reply({ error: 'POST만 받아요' }, 405, origin);

        let body;
        try { body = await request.json(); } catch (e) { return reply({ error: '형식 오류' }, 400, origin); }
        try { await hit(env, 'ai:' + clientIp(request), AI_LIMIT[0], AI_LIMIT[1]); } catch (e) {
            if (e instanceof TooMany) return reply({ error: e.message }, 429, origin);
            throw e;
        }
        const why = [];
        const text = await askGemini(ai.aiPrompt(petFrom(body)), env.GEMINI_KEY, why);
        // 실패 이유는 서버 기록에만 남기고, 화면에는 실패했다는 것만 알린다
        if (!text) { console.error('AI 실패', why.join(' | ')); return reply({ error: 'AI 응답 실패' }, 502, origin); }
        return reply({ text: text }, 200, origin);
    }
};
