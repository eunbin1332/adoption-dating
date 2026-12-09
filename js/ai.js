// AI 자기소개: 공고 항목만 Gemini에 넣고, 돌아온 글에 공고에 없는 내용이 섞이면 버린다.
// 빠른 모델을 먼저 쓰고, 혼잡(503) 등으로 실패하면 다음 모델로 넘어간다
var AI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.8-flash'];

// 보호소 공고에 자주 나오는 줄임말·전문 용어와 쉬운 뜻 (공고 원문 옆 괄호 설명, AI 쉬운 말 풀기에 함께 쓴다)
var SHELTER_TERMS = [
    ['동시입소', '함께 보호소에 들어옴'], ['입소', '보호소에 들어옴'], ['진드기도포', '진드기 약을 바름'], ['도포', '약을 바름'],
    ['동물인수제', '키울 수 없게 된 보호자가 보호소에 맡기는 제도'], ['구충', '기생충 약을 먹임'],
    ['심장사상충', '모기로 옮는 심장 기생충'], ['슬개골탈구', '무릎뼈가 빠지는 병'], ['슬개골', '무릎뼈'],
    ['외이염', '귀 속 염증'], ['개선충', '피부에 사는 진드기 감염'], ['파보', '파보바이러스 장염(전염병)'],
    ['디스템퍼', '개 홍역(전염병)'], ['범백', '고양이 범백혈구감소증(전염병)'], ['허피스', '고양이 감기 바이러스'],
    ['칼리시', '고양이 바이러스 감염'], ['교상', '물린 상처'], ['파행', '다리를 절며 걸음'],
    ['기립불가', '혼자 일어서지 못함'], ['후지', '뒷다리'], ['사시', '두 눈이 다른 곳을 봄'], ['안구', '눈'],
    ['백내장', '눈이 뿌옇게 흐려지는 병'], ['치석', '이에 붙은 단단한 때'], ['피모', '털과 피부'],
    ['신생자견', '갓 태어난 강아지'], ['자견', '새끼 강아지'], ['자묘', '새끼 고양이'], ['성견', '다 자란 개'],
    ['성묘', '다 자란 고양이'], ['노견', '나이 많은 개'], ['노묘', '나이 많은 고양이'], ['견사', '개 우리'],
    ['포획', '붙잡아 구조함'], ['배회', '떠돌아다님'], ['내장칩', '몸속 동물등록 칩'], ['마이크로칩', '몸속 동물등록 칩'],
    ['접종', '예방주사'], ['중성화', '새끼를 낳지 못하게 하는 수술'], ['TNR', '중성화 후 원래 살던 곳에 풀어 줌'],
    ['음성', '검사에서 병이 나오지 않음'], ['양성', '검사에서 병이 나옴'],
    // 실제 공고 1000건에서 더 찾은 말
    ['우전지', '오른쪽 앞다리'], ['좌전지', '왼쪽 앞다리'], ['우후지', '오른쪽 뒷다리'], ['좌후지', '왼쪽 뒷다리'],
    ['올무', '동물을 잡는 올가미'], ['전지', '앞다리'], ['모견', '어미 개'], ['모묘', '어미 고양이'], ['입질', '무는 행동'], ['단미', '꼬리를 짧게 자름'],
    ['티엔알', '중성화 후 원래 살던 곳에 풀어 줌'], ['예후불능', '회복을 기대하기 어려움'], ['비강', '콧속'],
    ['우안', '오른쪽 눈'], ['좌안', '왼쪽 눈'], ['부종', '부어오름'], ['키트검사', '간이 진단 검사']
];
// 다른 낱말 속에 들어 있는 경우는 빼고 찾는다 (예: 건전지의 "전지")
var TERM_GUARD = { '전지': '(?<!건)' };
var TERM_RE = new RegExp('(\\d+)\\s?두(?![부뇌])|' + SHELTER_TERMS.map(function (t) { return t[0]; })
    .sort(function (a, b) { return b.length - a.length; })
    .map(function (w) { return (TERM_GUARD[w] || '') + w; }).join('|'), 'g');

// 글을 [{text, mean}] 조각으로 나눈다. 줄임말 조각에만 mean(쉬운 뜻)이 붙는다. "2두"는 "2마리"
function explainParts(text) {
    var parts = [], last = 0, m;
    text = text || '';
    TERM_RE.lastIndex = 0;
    while ((m = TERM_RE.exec(text))) {
        if (m.index > last) parts.push({ text: text.slice(last, m.index) });
        var mean = m[1] ? m[1] + '마리' : SHELTER_TERMS.find(function (t) { return t[0] === m[0]; })[1];
        parts.push({ text: m[0], mean: mean });
        last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return parts;
}

function termsIn(text) {
    var seen = {};
    return explainParts(text).filter(function (p) {
        if (!p.mean || seen[p.text]) return false;
        return (seen[p.text] = true);
    });
}

function aiPrompt(pet) {
    var terms = termsIn(pet.specialMark);
    var facts = [
        '종류: ' + pet.species,
        '품종: ' + pet.kindName,
        '나이: ' + (pet.age === null ? '모름' : (pet.age === 0 ? '1살 미만' : pet.age + '살')),
        '몸무게: ' + (pet.kg === null ? '모름' : pet.kg + 'kg'),
        '성별: ' + pet.sex,
        '특징(공고 원문): ' + (pet.specialMark || '없음')
    ].join('\n');
    var glossary = terms.length ? '\n줄임말 뜻: ' + terms.map(function (t) {
        return t.text + ' = ' + t.mean + (/두$/.test(t.text) ? '(이 아이 포함)' : '');
    }).join(', ') : '';
    return '아래는 보호소 입양 공고 내용이야.\n' + facts + glossary + '\n\n' +
        '이 동물이 직접 말하는 것처럼 1인칭 반말로 2문장 자기소개를 써 줘.\n' +
        '규칙:\n' +
        '1. 공고에 적힌 내용만 쓴다. 성격, 건강, 버릇, 과거 이야기를 지어내지 않는다.\n' +
        '2. 특징에 성격이 없으면 성격을 말하지 않는다.\n' +
        '3. 숫자는 공고에 있는 나이와 몸무게만 쓴다.\n' +
        '4. 특징에 건강 문제가 있으면 하나도 빠뜨리지 않고 모두 말한다. 건강 단어(예: 백내장, 피부병, 불편)는 공고에 적힌 그대로 쓴다.\n' +
        '5. 귀엽게 꾸미되 과장하지 않는다.\n' +
        '6. 보호소 줄임말(입소, 도포, 2두 같은 말)은 그대로 옮기지 말고, 처음 보는 사람도 알 수 있게 쉬운 말로 풀어 쓴다. 관리번호 같은 기호는 쓰지 않는다.\n' +
        '7. 특징의 항목들은 서로 따로 적힌 사실이다. "~해서", "~아서", "~때문에"처럼 원인과 결과로 잇지 않고 "~고", "~도"로 나열한다. 나쁜 예: "겁이 많아서 진드기 약을 발랐어". 좋은 예: "겁이 많아. 진드기 약도 발랐어".\n' +
        '응답은 JSON 하나만: {"intro": "자기소개", "evidence": ["특징 원문에서 그대로 옮긴 구절들"]}';
}

// 사실 검사: 근거 구절이 원문에 있는지, 공고에 없는 성격·건강 단어나 숫자가 들어가지 않았는지 본다
function checkIntro(pet, out) {
    if (!out || typeof out.intro !== 'string') return '형식 오류';
    var intro = out.intro.trim();
    if (intro.length < 8 || intro.length > 200) return '길이 오류';
    var mark = pet.specialMark || '';
    var bad = (out.evidence || []).find(function (e) { return !contains(mark, e); });
    if (bad) return '원문에 없는 근거: ' + bad;
    var trait = TRAIT_WORDS.find(function (t) {
        return t.words.some(function (w) { return contains(intro, w); }) && !hasTag(pet, t.tag);
    });
    if (trait) return '공고에 없는 성격: ' + trait.tag;
    // 줄임말을 쉬운 말로 푼 경우(예: 파행 → 다리를 절며)도 공고에 있는 내용으로 본다
    var markPlain = mark + ' ' + termsIn(mark).map(function (t) { return t.mean; }).join(' ');
    var health = HEALTH_WORDS.find(function (w) { return contains(intro, w) && !contains(markPlain, w); });
    if (health) return '공고에 없는 건강 정보: ' + health;
    // 빠뜨림 검사: 공고의 건강 문장마다 그 문장의 건강 단어(또는 줄임말의 쉬운 뜻)가 소개에 들어 있어야 한다
    var dropped = (pet.healthText ? pet.healthText.split(/,\s*/) : []).find(function (seg) {
        var words = HEALTH_WORDS.filter(function (w) { return contains(seg, w); })
            .concat(termsIn(seg).map(function (t) { return t.mean; }));
        return words.length && !words.some(function (w) { return contains(intro, w); });
    });
    if (dropped) return '공고의 건강 정보를 빠뜨림: ' + dropped;
    var allowed = [String(pet.age), String(pet.kg), pet.age === 0 ? '1' : ''].concat(mark.match(/\d+(\.\d+)?/g) || []);
    // "3두 동시 입소"는 이 아이를 빼면 친구 2마리라서 하나 적은 수도 허용한다
    termsIn(mark).forEach(function (t) {
        var n = /^(\d+)\s?두$/.exec(t.text);
        if (n && +n[1] > 1) allowed.push(String(+n[1] - 1));
    });
    var num = (intro.match(/\d+(\.\d+)?/g) || []).find(function (n) { return allowed.indexOf(n) < 0; });
    if (num) return '공고에 없는 숫자: ' + num;
    return null;
}

// AI 소개는 Gemini 키를 가진 중계 서버를 거친다. 로컬에 키가 있으면 서버가 안 될 때만 바로 묻는다
// 중계 서버 주소. 로컬 config.js에 aiProxy가 없어도 같은 서버를 써서 웹 버전과 똑같이 동작하게 한다
var AI_PROXY = 'https://adoption-dating-ai.eunbin1332.workers.dev';
function proxyUrl() { return (window.CONFIG && window.CONFIG.aiProxy) || AI_PROXY; }

function aiEnabled() {
    var c = window.CONFIG || {};
    return !!(c.geminiKey || proxyUrl());
}

function askProxy(pet) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 26000); // 서버가 모델 3번 x 8초까지 시도
    return fetch(proxyUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({ species: pet.species, kindName: pet.kindName, age: pet.age, kg: pet.kg, sex: pet.sex, specialMark: pet.specialMark })
    }).then(function (res) {
        clearTimeout(timer);
        if (!res.ok) throw new Error('중계 서버 실패');
        return res.json();
    }).then(function (json) {
        // 바로 물었을 때와 같은 모양으로 맞춘다
        return { candidates: [{ content: { parts: [{ text: json.text }] } }] };
    });
}

function aiIntro(pet) {
    if (!aiEnabled()) return Promise.resolve(null);
    var key = window.CONFIG.geminiKey;
    var cacheKey = 'sogaeting.ai3.' + pet.id; // ai3: 줄임말 풀기·원인-결과 금지 규칙 뒤의 소개 (예전 캐시는 쓰지 않음)
    try {
        var cached = localStorage.getItem(cacheKey);
        if (cached) return Promise.resolve(cached);
    } catch (e) { /* 저장소를 못 써도 새로 만든다 */ }

    function ask(i) {
        if (i >= AI_MODELS.length) return Promise.reject(new Error('모든 모델 실패'));
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, 15000);
        return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + AI_MODELS[i] + ':generateContent?key=' + encodeURIComponent(key), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
                contents: [{ parts: [{ text: aiPrompt(pet) }] }],
                generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
            })
        }).then(function (res) {
            clearTimeout(timer);
            if (!res.ok) return ask(i + 1);
            return res.json();
        }, function () { clearTimeout(timer); return ask(i + 1); });
    }

    // 중계 서버를 먼저 쓰고, 서버가 안 되면 로컬 키로 바로 묻는다
    return askProxy(pet).catch(function () { return key ? ask(0) : Promise.reject(new Error('AI 실패')); })
        .then(function (json) {
            var out = JSON.parse(json.candidates[0].content.parts[0].text);
            var problem = checkIntro(pet, out);
            if (problem) { console.warn('AI 소개를 버림:', problem, out.intro); return null; }
            try { localStorage.setItem(cacheKey, out.intro.trim()); } catch (e) { /* 캐시 실패는 무시 */ }
            return out.intro.trim();
        })
        .catch(function () { return null; });
}

if (typeof module !== 'undefined') {
    module.exports = { aiPrompt: aiPrompt, checkIntro: checkIntro, explainParts: explainParts, termsIn: termsIn };
}
