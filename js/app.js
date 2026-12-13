// 화면: 처음 → 사전 질문지(7단계) → 결과 → 소개팅 카드 → 매칭

var DEFAULT_LOC = { lat: 35.1335, lng: 129.1033, name: '부경대학교 대연캠퍼스' };
var DAILY_LIKES = 3;

var app = document.getElementById('app');
var state = {
    step: 0,
    profile: load('profile') || {},
    likes: load('likes') || [],
    curious: load('curious') || [],
    pets: [],
    ranked: [],
    index: 0
};

// ---------- 저장 (설문·좋아요는 이 브라우저에만 저장한다. 서버에 보내는 것은 account.js에서 사용자가 누를 때만) ----------
// 설문 답·좋아요·플랜은 로그인한 계정마다 따로 저장한다. 로그인하지 않으면 아무것도 저장·표시하지 않는다
function userKeys() { return ['profile', 'likes', 'daily', 'surveyDone', 'curious', 'plan']; }
function storeKey(key) {
    if (userKeys().indexOf(key) < 0) return 'sogaeting.' + key;
    var a = null;
    try { a = JSON.parse(localStorage.getItem('sogaeting.auth')); } catch (e) { /* 없음 */ }
    return a && a.user ? 'sogaeting.u' + a.user.id + '.' + key : null;
}
function load(key) {
    var k = storeKey(key);
    if (!k) return null;
    try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; }
}
function save(key, value) {
    var k = storeKey(key);
    if (!k) return;
    try { localStorage.setItem(k, JSON.stringify(value)); } catch (e) { /* 저장이 막혀도 화면은 동작 */ }
}
// 로그인 전에 쓰던 옛 저장값(계정 없이 저장된 설문·좋아요 등)은 지운다
try { userKeys().forEach(function (k) { localStorage.removeItem('sogaeting.' + k); }); } catch (e) { /* 무시 */ }
// 로그인·로그아웃할 때 그 계정의 설문·좋아요를 다시 불러온다
function reloadUserState() {
    state.profile = load('profile') || {};
    state.likes = load('likes') || [];
    state.curious = load('curious') || [];
    state.ranked = [];
    state.index = 0;
}
// 사전 질문지는 로그인한 입양 희망자만
function needAdopter(then) {
    if (typeof me !== 'function') return false;
    var u = me();
    if (u && u.role === 'adopter') return false;
    if (u) { toast('사전 질문지와 카드는 입양 희망자 계정으로 쓸 수 있어요'); return true; }
    renderAuth('login', then, 'adopter');
    return true;
}
function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}
function likesLeft() {
    var daily = load('daily') || {};
    return daily.date === todayKey() ? DAILY_LIKES - daily.count : DAILY_LIKES;
}
function useLike() {
    var daily = load('daily') || {};
    var count = daily.date === todayKey() ? daily.count + 1 : 1;
    save('daily', { date: todayKey(), count: count });
}

// ---------- 공통 ----------
function esc(text) {
    return String(text === null || text === undefined ? '' : text)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
// 10만 원 이상은 만 원 단위로, 그보다 작으면 소수 한 자리까지
function won(n) { return (n >= 100000 ? Math.round(n / 10000) : Math.round(n / 1000) / 10) + '만 원'; }
function toast(text) {
    var t = document.getElementById('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('show'); }, 2200);
}

// ---------- 사전 질문지 ----------
// 준비 확인 문항은 match.js의 READY_ITEMS에서 선택지(세부 점수)를 가져온다
function readyField(key, extra) {
    var item = READY_ITEMS.find(function (x) { return x.key === key; });
    return Object.assign({ key: key, type: 'single', stack: true, options: item.options.map(function (o) { return o[0]; }) }, extra);
}

// ---------- 함께 살면 생기는 일: 점수에는 넣지 않고, 결과에서 한 번 더 생각해 볼 점으로 보여 준다 ----------
// advice: 고른 답(순서)마다 결과 화면에 보여 줄 조언. null이면 따로 말하지 않는다
var CARE_ITEMS = [
    { key: 'kids', label: '집에 어린아이가 있나요?', options: ['없어요', '초등학생 이상이 있어요', '미취학 아이가 있어요'],
        advice: [null, '아이에게 동물을 대하는 법(갑자기 안거나 꼬리를 잡지 않기)을 먼저 알려 주세요.',
            '어린아이와 동물이 서로 다치지 않게 둘만 두지 않아요. 아이와 잘 지내는지 보호소에 꼭 물어보세요.'] },
    // 어린아이가 있을 때만 묻는다
    { key: 'kidsAllergy', label: '아이들이 동물 알레르기가 있나요?', when: function (p) { return !!p.kids && p.kids !== '없어요'; },
        options: ['없어요 (확인했어요)', '아직 모르겠어요', '있어요'],
        advice: [null, '입양 전에 병원에서 아이의 동물 알레르기를 먼저 확인해 주세요. 데려온 뒤에 알게 되면 다시 보내야 할 수도 있어요.',
            '알레르기가 있으면 함께 살기 어려울 수 있어요. 의사와 먼저 상담하고, 보호소에도 꼭 알려 주세요.'] },
    { key: 'space', label: '아이만의 공간(잠자리·화장실)을 따로 만들 수 있나요?', options: ['방이나 구석을 따로 내줄 수 있어요', '좁지만 한쪽은 내줄 수 있어요', '따로 내주기 어려워요'],
        advice: [null, null, '조용한 잠자리와 화장실 자리가 있어야 새 집에 적응해요. 입양 전에 자리부터 정해 주세요.'] },
    { key: 'petAllowed', label: '지금 사는 집에서 반려동물을 키워도 되나요?', desc: '임대 계약이나 아파트 관리 규약에 반려동물 금지인 곳도 있어요.',
        options: ['키워도 되는 집이에요', '아직 확인 전이에요', '금지인 곳이에요'],
        advice: [null, '집주인이나 관리사무소에 반려동물을 키워도 되는지 먼저 확인해 주세요.',
            '반려동물 금지인 집에서는 입양할 수 없어요. 키워도 되는 집으로 옮긴 뒤에 입양해 주세요.'] },
    { key: 'mess', label: '배변이나 구토를 치우는 데 거리낌이 없나요?', options: ['거리낌 없어요', '조금 꺼려지지만 치울 수 있어요', '많이 꺼려져요'],
        advice: [null, null, '적응하는 동안 배변 실수와 구토는 흔해요(특히 어린 아이와 나이 든 아이). 매일 치울 수 있는지 다시 생각해 보세요.'] },
    { key: 'smell', label: '배변 냄새나 구토 냄새에 예민한가요?', options: ['별로 안 예민해요', '조금 예민해요', '많이 예민해요'],
        advice: [null, null, '배변과 구토 냄새는 완전히 없앨 수 없어요. 매일 환기하고 화장실을 치울 수 있는지 생각해 보세요.'] },
    { key: 'noise', label: '아이가 짖거나 울 수 있어요. 그런 소리에 예민한가요?', desc: '방음이 잘 되는 집이면 좋아요.',
        options: ['괜찮아요', '조금 예민해요', '많이 예민해요'],
        advice: [null, '짖거나 우는 소리는 새 집에 적응하는 동안 특히 많아요. 이웃에게 들리는지도 미리 생각해 보세요.',
            '짖거나 우는 소리는 줄일 수는 있어도 없앨 수는 없어요. 방음이 잘 되는 집인지, 조용한 성격의 아이인지 보호소와 이야기해 보세요.'] },
    { key: 'training', label: '1살 미만 어린 아이를 데려온다면, 배변·물기 같은 교육 방법을 아나요?', desc: '어린 아이를 입양한다면 보호소에서 지금까지 어떻게 가르쳤는지, 어떤 훈육 방법이 이 아이에게 맞는지 물어보는 것이 좋아요.', options: ['알고 있어요', '입양 전에 배울게요', '잘 몰라요', '어린 아이는 생각 없어요'],
        advice: [null, '혼내기보다 칭찬으로 가르치는 기본 교육 방법을 입양 전에 배워 두면 첫 달이 훨씬 편해요.',
            '어린 아이는 배변·물기·짖음 교육이 꼭 필요해요. 칭찬으로 가르치는 방법을 입양 전에 배우고, 보호소에 지금까지 어떻게 가르쳤는지 물어보세요.', null] }
];
function careShown(it, p) { return !it.when || it.when(p); }
function careField(key) {
    var it = CARE_ITEMS.find(function (x) { return x.key === key; });
    return { key: key, type: 'single', stack: true, label: it.label, desc: it.desc, when: it.when, options: it.options };
}
// 결과 화면에 보여 줄 조언 (고른 답에 조언이 있는 것만)
function careAdvice(p) {
    return CARE_ITEMS.map(function (it) {
        if (!careShown(it, p)) return null;
        if (careBlocks(p).some(function (c) { return c.key === it.key; })) return null;
        var i = it.options.indexOf(p[it.key]);
        return i >= 0 && it.advice[i] ? { label: it.label, answer: p[it.key], text: it.advice[i] } : null;
    }).filter(Boolean);
}

var STEPS = [
    {
        part: '① 준비 확인', title: '어떤 마음으로 입양을 생각하고 있나요?',
        fields: [{ key: 'purpose', type: 'single', options: ['가족으로 평생 함께하고 싶어서', '보호소 아이에게 새 삶을 주고 싶어서', '함께 산책하며 건강하게 지내고 싶어서', '서로 의지하며 교감하고 싶어서', '가족 모두 함께 돌보고 싶어서'] }]
    },
    {
        part: '① 준비 확인', title: '돈 이야기를 먼저 해 볼게요',
        fields: [
            readyField('costInit', { label: '처음 한 번 · 약 22~34만 원 (보호소 입양 시 최대 15만 원 지원)', desc: '첫 진료(진찰·종합백신·혈액검사)와 용품. 지원 금액과 조건은 지역마다 달라요.' }),
            readyField('costMonth', { label: '매달 · 약 6.4~9.4만 원', desc: '사료·간식·미용·용품 (고양이~개, 병원비 제외)' }),
            readyField('costVet', { label: '병원비 · 평균 월 3~4만 원', desc: '평소엔 이 정도지만, 아프면 한 번에 수십만 원이 나올 수 있어요.' })
        ]
    },
    {
        part: '① 준비 확인', title: '함께 사는 사람과 앞으로의 계획',
        fields: [
            readyField('familyOk', { label: '가족 동의와 알레르기', desc: '함께 사는 사람이 모두 동의했고, 동물 알레르기가 없나요?' }),
            readyField('moving', { label: '1년 안에 이사 계획이 있나요?' })
        ]
    },
    {
        part: '① 준비 확인', title: '함께 살면 생기는 일',
        fields: [careField('kids'), careField('kidsAllergy'), careField('space'), careField('petAllowed')]
    },
    {
        part: '① 준비 확인', title: '솔직하게 답해 주세요',
        fields: [careField('mess'), careField('smell'), careField('noise'), careField('training')]
    },
    {
        part: '② 나의 생활', title: '어떤 집에서 지내나요?',
        fields: [
            { key: 'house', type: 'single', options: ['원룸', '아파트', '마당'], labels: ['원룸', '아파트', '마당 있는 집'] },
            { key: 'awayHours', type: 'slider', label: '하루에 집을 비우는 시간', min: 0, max: 12, unit: '시간' }
        ]
    },
    {
        part: '② 나의 생활', title: '하루 생활을 알려 주세요',
        fields: [
            { key: 'walk', type: 'single', label: '하루 산책할 수 있는 시간', options: [0, 1, 2], labels: ['30분 미만', '30분~1시간', '1시간 이상'] },
            { key: 'firstTime', type: 'single', label: '반려동물을 키워 본 적이 있나요?', options: [true, false], labels: ['처음이에요', '키워 봤어요'] },
            { key: 'otherPet', type: 'single', label: '지금 함께 사는 동물', options: ['없음', '개', '고양이'] }
        ]
    },
    {
        part: '③ 원하는 상대', title: '어떤 아이를 만나고 싶나요?',
        fields: [
            { key: 'wantSpecies', type: 'single', options: ['개', '고양이', '상관없음'] },
            { key: 'wantSize', type: 'multi', required: true, label: '크기 (여러 개 가능)', options: ['소형', '중형', '대형', '상관없음'] },
            { key: 'wantTags', type: 'multi', label: '원하는 성격 (선택, 여러 개 가능)', options: WANT_TAGS }
        ]
    },
    {
        part: '③ 원하는 상대', title: '만나러 갈 수 있는 거리',
        fields: [
            { key: 'maxKm', type: 'single', options: [5, 10, 20, 40], labels: ['5km', '10km', '20km', '40km'] },
            { key: 'loc', type: 'location' }
        ]
    }
];
var DEFAULTS = { awayHours: 6, wantTags: [], loc: DEFAULT_LOC };

function fieldHtml(f) {
    if (f.when && !f.when(state.profile)) return '';
    var value = state.profile[f.key];
    var head = f.label ? '<p class="q-label">' + esc(f.label) + '</p>' : '';
    if (f.desc) head += '<p class="q-desc">' + esc(f.desc) + '</p>';
    if (f.type === 'single' || f.type === 'multi') {
        return (f.stack ? '<div class="yesno">' : '') + head + '<div class="chips' + (f.stack ? ' stack' : '') + '">' + f.options.map(function (opt, i) {
            var on = f.type === 'multi' ? (value || []).indexOf(opt) >= 0 : value === opt;
            return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-key="' + f.key + '" data-i="' + i + '">' +
                esc(f.labels ? f.labels[i] : opt) + '</button>';
        }).join('') + '</div>' + (f.stack ? '</div>' : '');
    }
    if (f.type === 'slider') {
        return head + '<input type="range" min="' + f.min + '" max="' + f.max + '" value="' + value + '" data-key="' + f.key + '">' +
            '<p class="slider-value"><b id="v-' + f.key + '">' + value + '</b>' + f.unit + '</p>';
    }
    if (f.type === 'location') {
        var hasKey = window.CONFIG && window.CONFIG.kakaoKey;
        return '<p class="q-label">어디서 출발하나요?</p><p class="q-desc">선택한 위치: <b id="loc-name">' + esc(value.name) + '</b></p>' +
            (hasKey ?
                '<div class="loc-search"><input type="text" id="loc-query" placeholder="주소나 장소 검색 (예: 부경대학교)">' +
                '<button type="button" class="btn ghost" id="loc-find">찾기</button></div>' +
                '<div id="map" class="map"></div><p class="q-desc">지도를 눌러 위치를 직접 고를 수도 있어요.</p>' :
                '<p class="q-desc">config.js에 카카오맵 키를 넣으면 지도에서 직접 고를 수 있어요.</p>') +
            '<button type="button" class="btn ghost" id="use-loc">내 위치 쓰기</button>' +
            '<p class="near" id="near-count">' + nearText() + '</p>';
    }
    return '';
}

function stepDone(step) {
    return step.fields.every(function (f) {
        if (f.when && !f.when(state.profile)) return true;
        if (f.type === 'multi') return !f.required || (state.profile[f.key] || []).length > 0;
        if (f.type === 'slider' || f.type === 'location') return true;
        return state.profile[f.key] !== undefined;
    });
}

// 크기: "상관없음"을 고르면 나머지가 풀리고, 소형·중형·대형을 다 고르면 "상관없음"이 된다
function toggleSize(list, size) {
    if (size === '상관없음') return ['상관없음'];
    list = list.filter(function (s) { return s !== '상관없음'; });
    var pos = list.indexOf(size);
    if (pos >= 0) list.splice(pos, 1); else list.push(size);
    return list.length === 3 ? ['상관없음'] : list;
}

function renderStep() {
    if (needAdopter(function () { renderStep(); })) return;
    if (typeof setHere === 'function') setHere('survey'); else state.navKey = 'survey';
    var step = STEPS[state.step];
    Object.keys(DEFAULTS).forEach(function (k) { if (state.profile[k] === undefined) state.profile[k] = DEFAULTS[k]; });
    app.innerHTML =
        '<section class="screen">' +
        '<div class="progress"><span style="width:' + ((state.step + 1) / STEPS.length * 100) + '%"></span></div>' +
        '<p class="part">' + step.part + ' · ' + (state.step + 1) + ' / ' + STEPS.length + '</p>' +
        '<h1>' + esc(step.title) + '</h1>' +
        step.fields.map(fieldHtml).join('') +
        '<div class="nav">' +
        (state.step > 0 ? '<button type="button" class="btn ghost" id="prev">이전</button>' : '') +
        '<button type="button" class="btn" id="next"' + (stepDone(step) ? '' : ' disabled') + '>' +
        (state.step === STEPS.length - 1 ? '결과 보기' : '다음') + '</button></div></section>';
    if (step.fields.some(function (f) { return f.type === 'location'; })) initLocationMap();
}

// ---------- 출발 위치: 카카오맵에서 검색하거나 지도를 눌러 고른다 ----------
var kakaoReady = null, locMap = null, locMarker = null;

function loadKakao() {
    if (!kakaoReady) kakaoReady = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(window.CONFIG.kakaoKey) + '&autoload=false&libraries=services';
        s.onload = function () { kakao.maps.load(resolve); };
        s.onerror = reject;
        document.head.appendChild(s);
    });
    return kakaoReady;
}

function setLoc(lat, lng, name) {
    state.profile.loc = { lat: lat, lng: lng, name: name };
    save('profile', state.profile);
    var label = document.getElementById('loc-name');
    if (label) label.textContent = name;
    var near = document.getElementById('near-count');
    if (near) near.innerHTML = nearText();
    if (locMap && document.getElementById('map')) {
        var pos = new kakao.maps.LatLng(lat, lng);
        locMarker.setPosition(pos);
        locMap.panTo(pos);
    }
}

function initLocationMap() {
    var el = document.getElementById('map');
    if (!el) return;
    loadKakao().then(function () {
        var loc = state.profile.loc;
        var pos = new kakao.maps.LatLng(loc.lat, loc.lng);
        locMap = new kakao.maps.Map(el, { center: pos, level: 6 });
        locMarker = new kakao.maps.Marker({ position: pos, map: locMap });
        kakao.maps.event.addListener(locMap, 'click', function (e) {
            var lat = e.latLng.getLat(), lng = e.latLng.getLng();
            setLoc(lat, lng, '지도에서 고른 위치');
            new kakao.maps.services.Geocoder().coord2Address(lng, lat, function (res, status) {
                if (status === kakao.maps.services.Status.OK) setLoc(lat, lng, (res[0].road_address || res[0].address).address_name);
            });
        });
    }).catch(function () {
        el.textContent = '카카오맵을 불러오지 못했어요. 키와 등록한 사이트 주소를 확인하세요.';
    });
}

function findPlace() {
    var q = document.getElementById('loc-query').value.trim();
    if (!q || !locMap) return;
    new kakao.maps.services.Places().keywordSearch(q, function (data, status) {
        if (status !== kakao.maps.services.Status.OK) { toast('찾는 장소가 없어요'); return; }
        setLoc(+data[0].y, +data[0].x, data[0].place_name);
    });
}

app.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip[data-key]');
    if (chip) {
        var f = STEPS[state.step].fields.find(function (x) { return x.key === chip.dataset.key; });
        var i = +chip.dataset.i;
        if (f.key === 'wantSize') {
            state.profile.wantSize = toggleSize([].concat(state.profile.wantSize || []), f.options[i]);
        } else if (f.type === 'multi') {
            var list = (state.profile[f.key] || []).slice();
            var pos = list.indexOf(f.options[i]);
            if (pos >= 0) list.splice(pos, 1); else list.push(f.options[i]);
            state.profile[f.key] = list;
        } else {
            state.profile[f.key] = f.options[i];
        }
        save('profile', state.profile);
        renderStep();
        return;
    }
    if (e.target.id === 'next') {
        if (state.step < STEPS.length - 1) { state.step++; renderStep(); }
        else { save('surveyDone', true); if (typeof renderSide === 'function') renderSide(); renderResult(); }
    }
    if (e.target.id === 'prev') { state.step--; renderStep(); }
    if (e.target.id === 'use-loc') useMyLocation();
    if (e.target.id === 'loc-find') findPlace();
});

app.addEventListener('keydown', function (e) {
    if (e.target.id === 'loc-query' && e.key === 'Enter') findPlace();
});

app.addEventListener('input', function (e) {
    if (e.target.type !== 'range') return;
    state.profile[e.target.dataset.key] = +e.target.value;
    document.getElementById('v-' + e.target.dataset.key).textContent = e.target.value;
    save('profile', state.profile);
});

function useMyLocation() {
    if (!navigator.geolocation) { toast('이 브라우저는 위치를 쓸 수 없어요'); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
        setLoc(pos.coords.latitude, pos.coords.longitude, '내 위치');
    }, function () {
        toast('위치를 받지 못해 ' + DEFAULT_LOC.name + ' 기준으로 계산해요');
    });
}

// ---------- 결과 ----------
// 준비가 덜 된 이유: 점수를 많이 잃은 항목부터 (점수 자체는 화면에 보여 주지 않는다)
function notReadyReasons(p) {
    return careBlocks(p).concat(readinessBreakdown(p)
        .filter(function (r) { return r.points < r.item.max; })
        .sort(function (a, b) { return (b.item.max - b.points) - (a.item.max - a.points); })
        .map(function (r) { return r.item; }));
}

// 준비도 점수 80점부터 좋아요, 50점부터 카드 구경 (점수 계산은 match.js)
function readyToLike(p) {
    return readinessLevel(p) === 'like';
}

var LEVEL_TEXT = {
    view: '아래 이유 때문에 아직 준비가 덜 된 것 같아요. 지금은 <b>구경만</b> 할 수 있고, 준비를 마치면 좋아요가 열려요.',
    guide: '아래 이유 때문에 아직 준비가 안 된 것 같아요. 준비를 마치고 질문지를 다시 해 주세요.'
};

function careHtml(p) {
    var list = careAdvice(p);
    return '<h2>입양 전에 한 번 더 생각해 볼 점</h2>' + (list.length ?
        '<p class="q-desc">입양 뒤에 많이 겪는 일이에요. 막지는 않지만 보호소와 상담할 때 꼭 이야기해 보세요.</p>' +
        '<ul class="care-list">' + list.map(function (c) { return '<li><b>' + esc(c.answer) + '</b> ' + esc(c.text) + '</li>'; }).join('') + '</ul>' :
        '<p class="q-desc">함께 살면 생기는 일(어린아이, 공간, 집 규칙, 배변·구토, 냄새, 소리, 교육)에 걱정되는 답이 없어요.</p>');
}

function renderResult() {
    if (typeof setHere === 'function') setHere('result'); else state.navKey = 'result';
    var p = state.profile;
    var level = readinessLevel(p);
    var reasons = level === 'like' ? [] : notReadyReasons(p);
    var c = costEstimate(p.wantSpecies);
    var range = function (r) { return won(r[0]).replace(' 원', '') + ' ~ ' + won(r[1]); };
    app.innerHTML =
        '<section class="screen">' +
        '<p class="part">결과</p>' +
        '<h1>' + (level === 'like' ? '만날 준비가 됐어요' : '아직 준비가 덜 된 것 같아요') + '</h1>' +
        (level === 'like' ? '' : '<p class="lock-note">' + LEVEL_TEXT[level] + '</p>' +
            '<ul class="todo">' + reasons.map(function (it) { return '<li>' + esc(it.tip) + '</li>'; }).join('') + '</ul>') +
        careHtml(p) +
        '<h2>입양 비용 예상 (' + c.species + (p.wantSpecies === '상관없음' ? ' 기준' : '') + ')</h2>' +
        '<div class="cost total"><p class="cost-label">첫해 합계</p><p class="cost-value">약 ' + range(c.firstYear) + '</p>' +
        '<p class="q-desc">처음 비용 + 1년 매달 비용 + 1년 평균 병원비 − 보호소 입양 지원금(최대 15만 원)</p></div>' +
        '<div class="costs">' +
        '<div class="cost"><p class="cost-label">처음 한 번</p><p class="cost-value">약 ' + range(c.init) + '</p>' +
        '<p class="q-desc">첫 진료 약 ' + won(c.visit) + ' (진찰·종합백신·혈액검사) + 용품 10~20만 원 · 지원금 최대 15만 원 (지역마다 다름)</p></div>' +
        '<div class="cost"><p class="cost-label">매달</p><p class="cost-value">약 ' + won(c.monthly) + '</p>' +
        '<p class="q-desc">사료·간식·미용·용품 · 1년이면 약 ' + won(c.monthly * 12) + '</p></div>' +
        '<div class="cost warn"><p class="cost-label">병원비</p><p class="cost-value">평균 월 약 ' + won(c.vetMonthly) + '</p>' +
        '<p class="q-desc">평소엔 접종·검진 정도지만, 아프면 한 번에 수십만 원 · 비상금이나 보험 권장</p></div>' +
        '</div>' +
        '<p class="source-note">출처: 농림축산식품부 2025 반려동물 양육현황 조사(월평균 12.1만 원, 개 13.5만·고양이 9.2만, 그중 병원비 비율로 나눈 추정), 농림축산식품부 2025 동물병원 진료비 조사(초진 1.05만, 종합백신 개 2.6만·고양이 3.9만, 혈액검사 8.7만). 용품은 시중 가격 기준 참고 범위. 중성화가 안 된 아이는 수술비가 더 들어요.</p>' +
        '<div class="nav"><button type="button" class="btn' + (level === 'guide' ? '' : ' ghost') + '" id="redo">' +
        (level === 'guide' ? '준비하고 다시 하기' : '질문지 다시 하기') + '</button>' +
        (level === 'guide' ? '' : '<button type="button" class="btn" id="go-deck">' + (level === 'like' ? '나와 맞는 아이 보러 가기' : '아이들 구경하기') + '</button>') +
        '</div></section>';
    document.getElementById('redo').onclick = function () { state.step = 0; renderStep(); };
    if (level !== 'guide') document.getElementById('go-deck').onclick = startDeck;
}

// ---------- 소개팅 카드 ----------
// 사전 질문지를 끝까지(결과 보기까지) 한 사람만 카드를 본다. 답이 빠진 단계가 있으면 그 단계로 보낸다
function surveyDone() {
    return !!load('surveyDone') && STEPS.every(stepDone);
}
function needSurvey() {
    if (surveyDone()) return false;
    var i = STEPS.findIndex(function (s) { return !stepDone(s); });
    state.step = i < 0 ? STEPS.length - 1 : i;
    toast('사전 질문지를 끝까지 하면 카드가 열려요');
    renderStep();
    return true;
}
function startDeck() {
    if (needSurvey()) return;
    if (readinessLevel(state.profile) === 'guide') { renderResult(); return; }
    state.ranked = rankPets(state.profile, state.pets).filter(function (r) { return state.likes.indexOf(r.pet.id) < 0; });
    state.index = 0;
    renderDeck();
}

function traitHtml(pet) {
    var memo = pet.shelterMemo ? '<p class="shelter-memo"><b>보호소 메모</b> ' + esc(pet.shelterMemo) + '</p>' : '';
    if (!pet.traits.length) return memo + '<p class="no-info">성격 정보 없음 · 보호소에 물어보기</p>';
    return memo + '<div class="tags">' + pet.traits.map(function (t) {
        return '<span class="tag">' + esc(t.tag) + ' <small>' + esc(t.source) + '</small></span>';
    }).join('') + '</div>';
}

// 공고 원문: 받은 값을 고치지 않고 그대로 보여 주고, 실제 공고면 국가동물보호정보시스템 원문으로 연결한다
// 특징·발견 장소에 보호소 줄임말이 있으면 원문은 그대로 두고 바로 옆 괄호에 쉬운 뜻만 덧붙인다
var EXPLAIN_FIELDS = ['specialMark', 'happenPlace'];
function explainedHtml(text) {
    return explainParts(String(text)).map(function (p) {
        return esc(p.text) + (p.mean ? '<span class="term">(' + esc(p.mean) + ')</span>' : '');
    }).join('');
}
var RAW_FIELDS = [
    ['noticeNo', '공고번호'], ['kindFullNm', '품종'], ['colorCd', '색상'], ['age', '나이'], ['weight', '몸무게'],
    ['sexCd', '성별'], ['neuterYn', '중성화'], ['specialMark', '특징'], ['happenDt', '접수일'], ['happenPlace', '발견 장소'],
    ['noticeSdt', '공고 시작'], ['noticeEdt', '공고 마감'], ['careNm', '보호소'], ['careTel', '보호소 전화'], ['careAddr', '보호소 주소'], ['orgNm', '관할 기관']
];
function originalHtml(pet) {
    var rows = RAW_FIELDS.filter(function (f) { return pet.raw[f[0]]; }).map(function (f) {
        var value = pet.raw[f[0]];
        return '<dt>' + f[1] + '</dt><dd>' + (EXPLAIN_FIELDS.indexOf(f[0]) >= 0 ? explainedHtml(value) : esc(value)) + '</dd>';
    }).join('');
    var link = state.source === 'api' ?
        '<a class="link" href="https://www.animal.go.kr/front/awtis/public/publicDtl.do?desertionNo=' + encodeURIComponent(pet.id) + '" target="_blank" rel="noopener">국가동물보호정보시스템에서 원문 보기</a>' :
        '<p class="q-desc">샘플 데이터라 원문 공고가 없어요.</p>';
    return '<details><summary>공고 원문 보기</summary><dl>' + rows + '</dl>' + link + '</details>';
}

// 매칭 점수와 항목별 기준: 설문 답과 공고 내용을 비교한 점수라는 것을 함께 밝힌다 (성공 확률이 아님)
function matchScoreHtml(m) {
    var word = m.score >= 80 ? '잘 맞아요' : (m.score >= 60 ? '괜찮아요' : '확인할 점이 많아요');
    // 배점이 큰 항목부터 보여 준다 (같은 배점은 원래 순서)
    var rows = m.parts.map(function (p, i) { return { p: p, i: i }; })
        .sort(function (a, b) { return b.p.max - a.p.max || a.i - b.i; })
        .map(function (x) { return x.p; }).map(function (p) {
        return '<tr><th>' + esc(p.label) + '</th><td class="pts"><b>' + p.got + '</b> / ' + p.max + '</td>' +
            '<td><span class="bar"><i style="width:' + Math.round(p.got / p.max * 100) + '%"></i></span><small>' + esc(p.why) + '</small></td></tr>';
    }).join('');
    return '<div class="match-score">' +
        '<p class="match-total">매칭 점수 <b>' + m.score + '</b>점 <span>/ 100 · ' + word + '</span></p>' +
        '<details class="criteria"><summary>기준 보기</summary><table>' + rows + '</table>' +
        '<p class="q-desc">내 설문 답과 이 아이의 공고 내용을 항목마다 비교한 점수예요. 배점은 입양된 개가 보호소로 돌아온 이유(행동 문제 36%, 기존 동물과 안 맞음 18%, 기대와 다름 10% 등)의 비율을 따랐어요. 비용·알레르기·이사는 준비 확인에서 따로 봐요. 입양 성공 확률은 아니에요.</p>' +
        '</details></div>';
}

function cardHtml(r) {
    var pet = r.pet;
    var ddayBadge = pet.dday === null ? '' :
        '<span class="pill' + (pet.dday <= 3 ? ' urgent' : '') + '">' +
        (pet.dday < 0 ? '공고 기간 지남 · 보호 중' : (pet.dday === 0 ? '공고 오늘 마감' : 'D-' + pet.dday)) + '</span>';
    return '<article class="card" id="card">' +
        '<span class="stamp like-stamp">좋아요</span><span class="stamp pass-stamp">넘기기</span>' +
        '<div class="photo">' + (pet.photo ? '<img src="' + esc(pet.photo) + '" alt="' + esc(pet.kindName) + ' 사진" draggable="false">' : '<span>사진 준비 중</span>') + '</div>' +
        '<div class="card-body">' +
        '<h2>' + esc((pet.age === null ? '' : (pet.age === 0 ? '1살 미만' : pet.age + '살') + ' · ') + pet.kindName + (pet.kg === null ? '' : ' · ' + pet.kg + 'kg')) + '</h2>' +
        '<div class="pills">' + ddayBadge + '<span class="pill">' + esc(pet.sex) + '</span>' +
        (r.km === null ? '' : '<span class="pill">' + r.km.toFixed(1) + 'km</span>') + '</div>' +
        matchScoreHtml(r.match) +
        '<blockquote><span id="intro-text">' + esc(introOf(pet)) + '</span><small id="intro-label">' +
        (aiEnabled() ? 'AI가 소개를 쓰는 중…' : '공고 내용으로 만든 소개') + '</small></blockquote>' +
        traitHtml(pet) +
        (r.match.good.length ? '<p class="fit-title good">잘 맞는 점</p><ul class="fit">' + r.match.good.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>' : '') +
        (r.match.check.length ? '<p class="fit-title check">확인할 점</p><ul class="fit">' + r.match.check.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') +
        originalHtml(pet) +
        '</div></article>';
}

function renderDeck() {
    if (needSurvey()) return;
    if (typeof setHere === 'function') setHere('deck'); else state.navKey = 'deck';
    var left = likesLeft();
    var ready = readyToLike(state.profile);
    var head = '<div class="deck-head"><p>주변 <b>' + state.ranked.length + '</b>마리 · ' +
        (ready ? '좋아요 <b>' + Math.max(left, 0) + '</b>번 남음' : '<span class="locked">구경만 가능</span>') + '</p>' +
        '<button type="button" class="link" id="my-matches">내 매칭 ' + state.likes.length + '</button></div>';
    var r = state.ranked[state.index];
    if (!r) {
        app.innerHTML = '<section class="screen">' + head +
            '<h1>오늘 소개할 아이를 다 만났어요</h1><p class="q-desc">거리를 넓히거나 원하는 상대를 바꾸면 더 많은 아이를 만날 수 있어요.</p>' +
            '<div class="nav"><button type="button" class="btn ghost" id="edit">질문지 고치기</button></div></section>';
        document.getElementById('edit').onclick = function () { state.step = STEPS.length - 1; renderStep(); };
        document.getElementById('my-matches').onclick = renderMatches;
        return;
    }
    var noInfo = !r.pet.traits.length;
    app.innerHTML = '<section class="screen deck">' + head + cardHtml(r) +
        '<div class="actions">' +
        '<button type="button" class="btn ghost" id="pass">넘기기</button>' +
        (noInfo ? '<button type="button" class="btn ghost" id="curious">성격 궁금해요</button>' : '') +
        '<button type="button" class="btn like' + (ready ? '' : ' off') + '" id="like">' + (ready ? '좋아요' : '좋아요 잠김') + '</button></div>' +
        (ready ? '' : '<p class="lock-note">' + esc(notReadyReasons(state.profile).map(function (it) { return it.label; }).join(', ')) +
            ' 때문에 아직 준비가 덜 된 것 같아요. 준비를 마치면 좋아요가 열려요. <button type="button" class="link" id="redo-ready">준비 확인 다시 하기</button></p>') +
        '</section>';
    document.getElementById('pass').onclick = function () { next('left'); };
    document.getElementById('like').onclick = like;
    document.getElementById('my-matches').onclick = renderMatches;
    if (!ready) document.getElementById('redo-ready').onclick = function () { state.step = 1; renderStep(); };
    if (noInfo) document.getElementById('curious').onclick = function () {
        if (state.curious.indexOf(r.pet.id) < 0) { state.curious.push(r.pet.id); save('curious', state.curious); }
        // 보호소 화면의 "성격 궁금해요"에 모인다 (누가 눌렀는지는 보내지 않는다)
        sendCurious(r.pet).then(function () { toast('보호소에 성격을 물어봤어요. 보호소가 적으면 카드에 보여요'); })
            .catch(function () { toast('보호소에 물어볼 목록에 담았어요'); });
    };
    enableSwipe(document.getElementById('card'));
    fillAiIntro(r.pet);
    var after = state.ranked[state.index + 1];
    if (after) aiIntro(after.pet); // 다음 카드 소개를 미리 만들어 둔다
}

// AI 소개가 사실 검사를 통과하면 카드의 소개를 바꾸고, 실패하면 공고 내용으로 만든 소개를 그대로 둔다
function fillAiIntro(pet) {
    if (!aiEnabled()) return;
    aiIntro(pet).then(function (text) {
        var cur = state.ranked[state.index];
        var label = document.getElementById('intro-label');
        if (!cur || cur.pet.id !== pet.id || !label) return;
        if (text) {
            document.getElementById('intro-text').textContent = text;
            label.textContent = 'AI 작성 · 공고 내용만 사용 · 사실 검사 통과';
        } else {
            label.textContent = '공고 내용으로 만든 소개 (AI 소개가 사실 검사를 통과하지 못했거나 연결 실패)';
        }
    });
}

// 내 위치·반경·종류 조건으로 만날 수 있는 아이 수
function nearText() {
    if (!state.profile.maxKm) return '거리를 고르면 주변에 있는 아이 수를 알려 드려요.';
    return '이 위치에서 ' + state.profile.maxKm + 'km 안에 보호 중인 아이 <b>' + rankPets(state.profile, state.pets).length + '</b>마리';
}

function next(dir) {
    var card = document.getElementById('card');
    card.querySelector(dir === 'left' ? '.pass-stamp' : '.like-stamp').style.opacity = 1;
    card.classList.add(dir === 'left' ? 'out-left' : 'out-right');
    setTimeout(function () { state.index++; renderDeck(); }, 220);
}

function like() {
    if (!readyToLike(state.profile)) { toast(notReadyReasons(state.profile)[0].label + ' 준비가 먼저예요'); return; }
    if (likesLeft() <= 0) { toast('오늘 좋아요를 다 썼어요. 내일 다시 만나요'); return; }
    var r = state.ranked[state.index];
    useLike();
    state.likes.push(r.pet.id);
    save('likes', state.likes);
    if (typeof renderSide === 'function') renderSide();
    next('right');
    setTimeout(function () { showMatch(r); }, 260);
}

// 끌어서 넘기기: 오른쪽은 좋아요, 왼쪽은 넘기기. 끄는 동안 어느 쪽인지 도장으로 보여 준다
function enableSwipe(card) {
    var startX = null;
    var likeStamp = card.querySelector('.like-stamp'), passStamp = card.querySelector('.pass-stamp');
    function show(dx) {
        likeStamp.style.opacity = Math.max(0, Math.min(1, dx / 100));
        passStamp.style.opacity = Math.max(0, Math.min(1, -dx / 100));
    }
    // 마우스로 사진을 끌면 브라우저가 이미지 끌기를 시작해 스와이프가 끊기므로 막는다
    card.addEventListener('dragstart', function (e) { e.preventDefault(); });
    function reset() {
        startX = null;
        card.style.transition = '';
        card.style.transform = '';
        show(0);
    }
    card.addEventListener('pointercancel', reset);
    card.addEventListener('pointerdown', function (e) {
        if (e.target.closest('details, a, button')) return;
        if (e.pointerType === 'mouse') e.preventDefault(); // 끄는 동안 글자가 선택되지 않게
        startX = e.clientX;
        card.setPointerCapture(e.pointerId);
        card.style.transition = 'none';
    });
    card.addEventListener('pointermove', function (e) {
        if (startX === null) return;
        var dx = e.clientX - startX;
        card.style.transform = 'translateX(' + dx + 'px) rotate(' + dx / 20 + 'deg)';
        show(dx);
    });
    card.addEventListener('pointerup', function (e) {
        if (startX === null) return;
        var dx = e.clientX - startX;
        reset();
        if (dx > 100) like();
        else if (dx < -100) next('left');
    });
}

// ---------- 매칭 ----------
function mapLink(pet) {
    return pet.lat !== null ?
        'https://map.kakao.com/link/map/' + encodeURIComponent(pet.careNm) + ',' + pet.lat + ',' + pet.lng :
        'https://map.kakao.com/link/search/' + encodeURIComponent(pet.careAddr || pet.careNm);
}

function matchDetailHtml(r) {
    var pet = r.pet;
    var asks = r.match.check.filter(function (c) { return c.indexOf('확인') >= 0 || c.indexOf('물어보기') >= 0 || c.indexOf('정보 없음') >= 0; });
    var notes = costNotes(pet);
    return '<p class="shelter"><b>' + esc(pet.careNm) + '</b>' + (r.km === null ? '' : ' · 약 ' + r.km.toFixed(1) + 'km') + '</p>' +
        // PC에서는 전화가 걸리지 않으니 번호를 버튼에 글자로도 보여 준다
        '<div class="row-btns">' + (pet.careTel ?
            '<a class="btn" href="tel:' + esc(pet.careTel.replace(/[^\d+]/g, '')) + '">전화하기 · ' + esc(pet.careTel) + '</a>' :
            '<span class="btn off">전화번호 없음</span>') +
        '<a class="btn ghost" href="' + mapLink(pet) + '" target="_blank" rel="noopener">길찾기</a></div>' +
        interestBoxHtml(r) +
        (notes.length ? '<p class="fit-title check">이 아이의 비용</p><ul class="fit">' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="fit-title">방문 전 체크리스트</p><ul class="checklist">' +
        '<li>함께 살 가족이 모두 같이 방문하기</li>' +
        asks.map(function (a) { return '<li>보호소에 물어보기: ' + esc(a.replace(' · 보호소에 물어보기', '')) + '</li>'; }).join('') +
        '<li>입양 절차와 입양 교육 일정 확인하기</li>' +
        '<li>입양 후 6개월 안에 입양비 지원 신청하기 (지역마다 다름)</li>' +
        '<li>입양하면 30일 안에 동물등록하기</li></ul>' +
        '<div class="after-info"></div>' +
        '<p class="q-desc">입양 신청과 계약은 보호소 방문과 상담으로 진행돼요. 이 사이트는 보호소에 입양 관심을 전하는 데까지 도와요.</p>';
}

// 입양 후 가까운 동물병원과 동물등록 대행업체 (실제 데이터를 쓸 때만)
function placeList(list, withKm) {
    if (!list.length) return '<p class="q-desc">근처에서 찾지 못했어요.</p>';
    return '<ul class="places">' + list.map(function (p) {
        return '<li><b>' + esc(p.name) + '</b>' + (withKm ? ' · ' + p.km.toFixed(1) + 'km' : '') +
            '<br><small>' + esc(p.addr) + '</small>' +
            (p.tel ? ' <a href="tel:' + esc(p.tel) + '">' + esc(p.tel) + '</a>' : '') + '</li>';
    }).join('') + '</ul>';
}

function fillAfter() {
    var boxes = document.querySelectorAll('.after-info');
    if (!boxes.length || state.source !== 'api' || !(window.CONFIG && window.CONFIG.kakaoKey)) return;
    boxes.forEach(function (b) { b.innerHTML = '<p class="q-desc">근처 동물병원과 등록대행업체를 찾는 중…</p>'; });
    afterAdoptionInfo(state.profile.loc).then(function (info) {
        var html = !info ? '' :
            '<p class="fit-title">입양 후 가까운 곳 · ' + esc(info.region.sido + ' ' + info.region.sigungu) + '</p>' +
            '<p class="q-desc">동물병원 (내 위치에서 가까운 순)</p>' + placeList(info.hospitals, true) +
            '<p class="q-desc">동물등록 대행업체 (입양 후 30일 안에 등록)</p>' + placeList(info.agencies, false) +
            '<p class="source-note">출처: 한국문화정보원 반려동물 동반 가능 문화시설, 농림축산검역본부 반려동물 등록대행업체 정보</p>';
        boxes.forEach(function (b) { b.innerHTML = html; });
    });
}

function showMatch(r) {
    var layer = document.createElement('div');
    layer.className = 'modal';
    layer.innerHTML = '<div class="modal-box"><p class="pill match">매칭 성공</p><h2>이 아이를 만나러 갈까요?</h2>' +
        matchDetailHtml(r) + '<button type="button" class="btn" id="close">계속 보기</button></div>';
    document.body.appendChild(layer);
    layer.querySelector('#close').onclick = function () { layer.remove(); };
    fillAfter();
    loadMine().then(function () { fillInterestBoxes([r]); });
}

function renderMatches() {
    if (needAdopter(function () { renderMatches(); })) return;
    if (typeof setHere === 'function') setHere('matches'); else state.navKey = 'matches';
    var rows = rankPets(Object.assign({}, state.profile, { maxKm: 100000, keepUnknown: true, wantSpecies: '상관없음' }), state.pets)
        .filter(function (r) { return state.likes.indexOf(r.pet.id) >= 0; });
    app.innerHTML = '<section class="screen"><p class="part">내 매칭</p><h1>만나러 갈 아이 ' + rows.length + '</h1>' +
        (rows.length ? rows.map(function (r) {
            return '<div class="match-item"><h2>' + esc(r.pet.kindName) + ' · ' + (r.pet.age === 0 ? '1살 미만' : r.pet.age + '살') + '</h2>' +
                matchDetailHtml(r) + feedbackLinkHtml(r) + planBoxHtml(r) + '</div>';
        }).join('') : '<p class="q-desc">아직 좋아요를 누른 아이가 없어요.</p>') +
        '<div class="nav"><button type="button" class="btn" id="back">카드로 돌아가기</button></div></section>';
    document.getElementById('back').onclick = function () { if (state.ranked.length) renderDeck(); else startDeck(); };
    fillAfter();
    loadMine().then(function () { fillInterestBoxes(rows); fillFeedbackLinks(); });
}

// ---------- 시작 ----------
function renderHome() {
    if (typeof setHere === 'function') setHere('home'); else state.navKey = 'home';
    app.innerHTML = '<section class="screen home">' +
        '<p class="part">딱딱한 공고 대신, 소개팅처럼</p>' +
        '<h1>나와 잘 맞는 아이를<br>소개받아 보세요</h1>' +
        '<p class="q-desc">질문 몇 개로 내 생활에 맞는 보호소 아이들을 만나요. 만남은 가볍게, 입양은 신중하게.</p>' +
        '<div class="nav"><button type="button" class="btn" id="start">' + (me() ? '사전 질문지 시작하기' : '로그인하고 사전 질문지 시작하기') + '</button></div>' +
        (me() ? '' : '<p class="q-desc">사전 질문지와 소개팅 카드는 로그인한 뒤에 쓸 수 있어요. 처음이면 회원가입부터 해 주세요.</p>') +
        (state.likes.length ? '<button type="button" class="link" id="home-matches">내 매칭 ' + state.likes.length + '</button>' : '') +
        (me() && me().role === 'shelter' ? '<button type="button" class="btn ghost" data-go="shelter">보호소 화면 열기</button>' : '') +
        '<button type="button" class="link" data-go="community">커뮤니티 · 입양 후기와 질문</button>' +
        '</section>';
    document.getElementById('start').onclick = function () { state.step = 0; renderStep(); };
    if (state.likes.length) document.getElementById('home-matches').onclick = renderMatches;
}

document.getElementById('home').onclick = function () { navTo('home'); };

// 동물보호센터 정보에 없는 보호소는 공고의 보호소 주소를 카카오로 좌표로 바꾼다
function fillMissingCoords(pets) {
    var missing = pets.filter(function (p) { return p.lat === null && p.careAddr.trim(); });
    if (!missing.length || !(window.CONFIG && window.CONFIG.kakaoKey)) return Promise.resolve();
    return loadKakao().then(function () {
        var geocoder = new kakao.maps.services.Geocoder();
        var addrs = missing.map(function (p) { return p.careAddr.trim(); })
            .filter(function (a, i, list) { return list.indexOf(a) === i; });
        return Promise.all(addrs.map(function (addr) {
            return new Promise(function (resolve) {
                geocoder.addressSearch(addr, function (res, status) {
                    if (status === kakao.maps.services.Status.OK) {
                        missing.forEach(function (p) {
                            if (p.careAddr.trim() === addr) { p.lat = +res[0].y; p.lng = +res[0].x; }
                        });
                    }
                    resolve();
                });
            });
        }));
    }).catch(function () { /* 카카오를 못 쓰면 거리 모르는 아이는 카드에서 빠진다 */ });
}

loadAnimals().then(function (result) {
    var today = new Date();
    state.source = result.source;
    state.pets = result.items.map(function (item) { return normalizeAnimal(item, today); });
    var badge = document.getElementById('source');
    badge.textContent = result.source === 'api' ? '실제 공고 ' + state.pets.length + '건' : '샘플 데이터';
    if (result.error) toast('공고를 불러오지 못해 샘플 데이터로 보여 드려요');
    renderHome();
    return loadNotes().then(function () { return fillMissingCoords(state.pets); });
});
