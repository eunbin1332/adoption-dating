// AI 자기소개: 공고 항목만 Gemini에 넣고, 돌아온 글에 공고에 없는 내용이 섞이면 버린다.
// 빠른 모델을 먼저 쓰고, 혼잡(503) 등으로 실패하면 다음 모델로 넘어간다
var AI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.8-flash'];

function aiPrompt(pet) {
    var facts = [
        '종류: ' + pet.species,
        '품종: ' + pet.kindName,
        '나이: ' + (pet.age === null ? '모름' : (pet.age === 0 ? '1살 미만' : pet.age + '살')),
        '몸무게: ' + (pet.kg === null ? '모름' : pet.kg + 'kg'),
        '성별: ' + pet.sex,
        '특징(공고 원문): ' + (pet.specialMark || '없음')
    ].join('\n');
    return '아래는 보호소 입양 공고 내용이야.\n' + facts + '\n\n' +
        '이 동물이 직접 말하는 것처럼 1인칭 반말로 2문장 자기소개를 써 줘.\n' +
        '규칙:\n' +
        '1. 공고에 적힌 내용만 쓴다. 성격, 건강, 버릇, 과거 이야기를 지어내지 않는다.\n' +
        '2. 특징에 성격이 없으면 성격을 말하지 않는다.\n' +
        '3. 숫자는 공고에 있는 나이와 몸무게만 쓴다.\n' +
        '4. 특징에 건강 문제가 있으면 숨기지 않고 그대로 말한다.\n' +
        '5. 귀엽게 꾸미되 과장하지 않는다.\n' +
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
    var health = HEALTH_WORDS.find(function (w) { return contains(intro, w) && !contains(mark, w); });
    if (health) return '공고에 없는 건강 정보: ' + health;
    var allowed = [String(pet.age), String(pet.kg), pet.age === 0 ? '1' : ''].concat(mark.match(/\d+(\.\d+)?/g) || []);
    var num = (intro.match(/\d+(\.\d+)?/g) || []).find(function (n) { return allowed.indexOf(n) < 0; });
    if (num) return '공고에 없는 숫자: ' + num;
    return null;
}

// 로컬은 Gemini 키로 바로 묻고, 웹 배포본은 키를 가진 중계 서버(aiProxy)를 거친다
function aiEnabled() {
    var c = window.CONFIG || {};
    return !!(c.geminiKey || c.aiProxy);
}

function askProxy(pet) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 26000); // 서버가 모델 3번 x 8초까지 시도
    return fetch(window.CONFIG.aiProxy, {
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
    var cacheKey = 'sogaeting.ai.' + pet.id;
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
                generationConfig: { responseMimeType: 'application/json', temperature: 0.4 }
            })
        }).then(function (res) {
            clearTimeout(timer);
            if (!res.ok) return ask(i + 1);
            return res.json();
        }, function () { clearTimeout(timer); return ask(i + 1); });
    }

    return (key ? ask(0) : askProxy(pet))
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
    module.exports = { aiPrompt: aiPrompt, checkIntro: checkIntro };
}
