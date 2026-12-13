// 사이드 메뉴(접고 펼 수 있음)와 메뉴에서 여는 화면: 첫 30일 플랜, 보호소 지도, 웹사이트 정보,
// 보호소 담당자 기능 안내, 관리자(보호소 승인). 화면 이동은 navTo(키) 하나로 한다.

// ---------- 화면 이동 ----------
var NAV = {
    home: function () { renderHome(); },
    // 질문지를 이미 끝냈으면 바로 처음부터 지우지 않고 다시 할지 먼저 묻는다
    survey: function () { if (surveyDone()) renderSurveyDone(); else { state.step = 0; renderStep(); } },
    'survey-redo': function () { state.step = 0; renderStep(); },
    location: function () { renderLocation(); },
    guide: function () { renderGuide(); },
    feedback: function () { renderFeedback(); },
    result: function () { renderResult(); },
    deck: function () { startDeck(); }, // 질문지를 안 끝냈으면 startDeck이 질문지로 보낸다
    matches: function () { renderMatches(); },
    plan: function () { if (!needAdopter(function () { renderPlans(); })) renderPlans(); },
    map: function () { renderShelterMap(); },
    community: function () { renderCommunity('all'); },
    about: function () { renderAbout(); },
    login: function () { renderAuth('login'); },
    signup: function () { renderAuth('signup'); },
    account: function () { renderAccount(); },
    'shelter-guide': function () { renderShelterGuide(); },
    shelter: function () { openShelter('interests'); },
    'shelter-interests': function () { openShelter('interests'); },
    'shelter-curious': function () { openShelter('curious'); },
    'shelter-notes': function () { openShelter('notes'); },
    admin: function () { renderAdmin(); }
};
function navTo(key) {
    if (!NAV[key]) key = 'home';
    if (key !== state.navKey) state.prevNav = state.navKey;
    setHere(key);
    if (window.matchMedia('(max-width: 899px)').matches) document.body.classList.remove('side-open');
    NAV[key]();
    window.scrollTo(0, 0);
}
// 보호소 화면: 보호소 계정은 자기 보호소, 관리자는 관리자 화면에서 고른 보호소(읽기 전용)
function openShelter(tab) {
    var u = me();
    if (u && u.admin && u.role !== 'shelter' && !state.viewAs) { renderAdmin(); return; }
    requireLogin(u && u.admin ? null : 'shelter', function () { renderShelter(tab); });
}

// ---------- 사이드 메뉴 ----------
function sideItem(key, label, extra) {
    return '<button type="button" class="side-item" data-nav="' + key + '">' + label + (extra ? '<span class="side-badge">' + extra + '</span>' : '') + '</button>';
}
function renderSide() {
    var side = document.getElementById('side');
    if (!side) return;
    var u = me();
    var plans = Object.keys(load('plan') || {}).length;
    side.innerHTML =
        '<div class="side-user">' + (u ?
            '<b>' + esc(u.nickname || u.name) + '</b><small>' + (u.role === 'shelter' ? esc(u.shelterName) + ' · ' + verifyText(u.verified) : '입양 희망자') + (u.admin ? ' · 관리자' : '') + '</small>' :
            '<b>로그인하지 않았어요</b><small>로그인하면 사전 질문지와 소개팅 카드를 쓸 수 있어요</small>') + '</div>' +
        '<p class="side-title">소개팅</p>' +
        sideItem('survey', '사전 질문지') +
        sideItem('deck', '소개팅 카드', surveyDone() ? '' : '질문지 먼저') +
        sideItem('matches', '내 매칭', state.likes.length || '') +
        sideItem('plan', '첫 30일 플랜', plans || '') +
        sideItem('feedback', '매칭 만족도 설문') +
        sideItem('location', '내 위치 변경') +
        '<p class="side-title">둘러보기</p>' +
        sideItem('map', '보호소 지도') +
        sideItem('guide', '입양 가이드') +
        sideItem('community', '커뮤니티') +
        sideItem('about', '웹사이트 정보') +
        '<p class="side-title">보호소 담당자</p>' +
        (u && u.role === 'shelter' ?
            sideItem('shelter-interests', '입양 희망자') + sideItem('shelter-curious', '성격 궁금해요') + sideItem('shelter-notes', '성격 입력') : '') +
        sideItem('shelter-guide', '담당자 기능 안내') +
        (u && u.admin ? '<p class="side-title">관리자</p>' + sideItem('admin', '보호소 승인 · 보호소 화면 보기') : '') +
        '<p class="side-title">내 계정</p>' +
        (u ? sideItem('account', '마이페이지') + '<button type="button" class="side-item" id="side-logout">로그아웃</button>' :
            sideItem('login', '로그인') + sideItem('signup', '회원가입'));
    var out = document.getElementById('side-logout');
    if (out) out.onclick = askLogout;
    markSide(state.shelterTab && state.navKey && state.navKey.indexOf('shelter') === 0 ? 'shelter-' + state.shelterTab : state.navKey);
}
function markSide(key) {
    if (key === 'shelter') key = 'shelter-' + (state.shelterTab || 'interests');
    document.querySelectorAll('.side-item[data-nav]').forEach(function (b) { b.classList.toggle('on', b.dataset.nav === key); });
}
document.addEventListener('click', function (e) {
    var item = e.target.closest('[data-nav]');
    if (item) { navTo(item.dataset.nav); return; }
    if (e.target.closest('#menu-toggle')) toggleSide();
    if (e.target.id === 'side-backdrop') document.body.classList.remove('side-open');
});
// 넓은 화면에서는 접기·펼치기(기억함), 좁은 화면에서는 왼쪽에서 열리는 메뉴
function toggleSide() {
    if (window.matchMedia('(max-width: 899px)').matches) { document.body.classList.toggle('side-open'); return; }
    var closed = document.body.classList.toggle('side-closed');
    save('sideClosed', closed);
}
if (load('sideClosed')) document.body.classList.add('side-closed');

// 플랜을 시작하거나 지우면 지금 보는 화면을 다시 그린다
function rerenderPlanScreen() { if (state.navKey === 'plan') renderPlans(); else renderMatches(); renderSide(); }

// ---------- 첫 30일 플랜 ----------
function renderPlans() {
    if (!state.profile.loc) state.profile.loc = DEFAULT_LOC;
    var plans = load('plan') || {};
    var ids = Object.keys(plans);
    app.innerHTML = '<section class="screen"><p class="part">첫 30일 플랜</p><h1>입양 후 30일, 날짜별로 챙길 일</h1>' +
        PLAN_NOTE +
        (ids.length ? ids.map(function (id) {
            var pet = state.pets.find(function (p) { return p.id === id; });
            return '<div class="match-item"><h2>' + (pet ? esc(pet.kindName) + ' · ' + (pet.age === 0 ? '1살 미만' : (pet.age === null ? '' : pet.age + '살')) + ' · ' + esc(pet.careNm) : '공고가 내려간 아이 (' + esc(id) + ')') + '</h2>' +
                planBoxHtml({ pet: { id: id } }) + '</div>';
        }).join('') :
            '<p class="q-desc">아직 시작한 플랜이 없어요. "내 매칭"에서 입양한 아이에 <b>입양했어요 · 플랜 시작</b>을 누르면, 그날부터 아래 일정이 날짜와 함께 나와요.</p>' +
            '<ul class="plan-list">' + PLAN.map(function (p) { return '<li><b>' + p[1] + '</b> ' + esc(p[2]) + '</li>'; }).join('') + '</ul>' +
            '<div class="nav"><button type="button" class="btn" data-nav="matches">내 매칭으로</button></div>') +
        // 입양 전에도 미리 볼 수 있게: 내 위치 근처 동물병원(첫 검진)과 동물등록 대행업체(30일 안 등록)
        '<h2 id="after-title">입양 후 가까운 곳</h2>' +
        '<p class="q-desc">' + esc((state.profile.loc || DEFAULT_LOC).name) + ' 기준이에요. <button type="button" class="link" data-nav="location">내 위치 변경</button></p>' +
        '<div class="after-info"></div>' +
        '<p class="source-note">동물등록: 동물보호법에 따라 2개월령 이상 개는 소유한 날부터 30일 안에 등록해야 해요. 입양비 지원 조건은 지자체마다 달라요.</p></section>';
    var box = app.querySelector('.after-info');
    if (state.source === 'api' && window.CONFIG && window.CONFIG.kakaoKey) fillAfter();
    else box.innerHTML = '<p class="q-desc">실제 공고를 불러왔을 때 내 위치 근처 동물병원과 등록대행업체가 보여요. (지금은 공공데이터 서버에 연결되지 않아 샘플 데이터예요)</p>';
}

// ---------- 보호소 지도 ----------
function shelterGroups() {
    var g = {};
    state.pets.forEach(function (p) {
        var key = shelterKeyOf(p);
        if (!key) return;
        if (!g[key]) g[key] = { key: key, name: p.careNm, addr: p.careAddr, tel: p.careTel, lat: p.lat, lng: p.lng, pets: [] };
        if (g[key].lat === null && p.lat !== null) { g[key].lat = p.lat; g[key].lng = p.lng; }
        g[key].pets.push(p);
    });
    var loc = state.profile.loc || DEFAULT_LOC;
    return Object.keys(g).map(function (k) {
        var s = g[k];
        s.km = s.lat === null ? null : distanceKm(loc, s);
        return s;
    }).sort(function (a, b) { return (a.km === null) - (b.km === null) || (a.km || 0) - (b.km || 0); });
}
function renderShelterMap() {
    var list = shelterGroups();
    var loc = state.profile.loc || DEFAULT_LOC;
    var hasKey = window.CONFIG && window.CONFIG.kakaoKey;
    app.innerHTML = '<section class="screen"><p class="part">보호소 지도</p><h1>가까운 보호소와 아이들</h1>' +
        '<div class="loc-bar"><span>기준 위치 <b>' + esc(loc.name || '기준 위치') + '</b></span><button type="button" class="btn ghost small" data-nav="location">내 위치 변경</button></div>' +
        '<p class="q-desc">지금 공고가 있는 보호소 ' + list.length + '곳, 가까운 순이에요. 지도의 숫자는 보호 중인 아이 수예요.</p>' +
        (hasKey ? '<div id="shelter-map" class="map tall"></div>' : '') +
        '<div id="shelter-info"></div>' +
        '<ul class="shelter-list">' + list.slice(0, 40).map(function (s) {
            return '<li><button type="button" class="shelter-row" data-shelter="' + esc(s.key) + '"><b>' + esc(s.name) + '</b>' +
                '<small>' + (s.km === null ? '거리 모름' : s.km.toFixed(1) + 'km') + ' · 아이 ' + s.pets.length + '마리</small></button></li>';
        }).join('') + '</ul></section>';
    var markers = {};
    function select(key) {
        var s = list.find(function (x) { return x.key === key; });
        if (!s) return;
        var dogs = s.pets.filter(function (p) { return p.species === '개'; }).length;
        document.getElementById('shelter-info').innerHTML = '<div class="request"><p class="request-animal">' + esc(s.name) + '</p>' +
            '<p class="q-desc">' + esc(s.addr) + (s.km === null ? '' : ' · ' + s.km.toFixed(1) + 'km') + '</p>' +
            '<p>보호 중 <b>' + s.pets.length + '</b>마리 (개 ' + dogs + ' · 고양이 ' + (s.pets.length - dogs) + ')</p>' +
            '<div class="row-btns">' + (s.tel ? '<a class="btn" href="tel:' + esc(s.tel.replace(/[^\d+]/g, '')) + '">전화 · ' + esc(s.tel) + '</a>' : '') +
            '<a class="btn ghost" href="' + mapLink(s.pets[0]) + '" target="_blank" rel="noopener">길찾기</a></div>' +
            '<div class="mini-pets">' + s.pets.slice(0, 8).map(function (p) {
                return '<span class="mini-pet">' + (p.photo ? '<img src="' + esc(p.photo) + '" alt="" loading="lazy">' : '<i></i>') +
                    '<small>' + esc(p.kindName) + (p.age === null ? '' : ' · ' + (p.age === 0 ? '1살 미만' : p.age + '살')) + '</small></span>';
            }).join('') + '</div></div>';
        if (window.kakao && kakao.maps && markers[key] && map) map.panTo(new kakao.maps.LatLng(s.lat, s.lng));
    }
    app.querySelector('.shelter-list').onclick = function (e) {
        var b = e.target.closest('[data-shelter]');
        if (!b) return;
        select(b.dataset.shelter);
        document.getElementById('shelter-info').scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    var map = null;
    if (!hasKey) return;
    loadKakao().then(function () {
        var el = document.getElementById('shelter-map');
        if (!el) return;
        map = new kakao.maps.Map(el, { center: new kakao.maps.LatLng(loc.lat, loc.lng), level: 9 });
        new kakao.maps.CustomOverlay({ map: map, position: new kakao.maps.LatLng(loc.lat, loc.lng), content: '<span class="map-me">내 위치</span>', yAnchor: 1.4 });
        list.forEach(function (s) {
            if (s.lat === null) return;
            var pin = document.createElement('button');
            pin.type = 'button';
            pin.className = 'map-pin';
            pin.textContent = s.pets.length;
            pin.title = s.name;
            pin.onclick = function () { select(s.key); };
            markers[s.key] = new kakao.maps.CustomOverlay({ map: map, position: new kakao.maps.LatLng(s.lat, s.lng), content: pin, yAnchor: 0.5 });
        });
    }).catch(function () {
        var el = document.getElementById('shelter-map');
        if (el) el.textContent = '카카오맵을 불러오지 못했어요. 아래 목록에서 보호소를 고를 수 있어요.';
    });
}

// ---------- 사전 질문지를 이미 끝냈을 때 ----------
function renderSurveyDone() {
    setHere('survey');
    app.innerHTML = '<section class="screen"><p class="part">사전 질문지</p><h1>사전 질문지를 이미 끝냈어요</h1>' +
        '<p class="q-desc">처음부터 다시 답할까요? 다시 하면 매칭 점수와 좋아요 가능 여부가 새 답으로 바뀌어요. 지금 답은 다시 할 때 그대로 채워져 있어서 바뀐 것만 고치면 돼요.</p>' +
        '<div class="row-btns"><button type="button" class="btn" data-nav="survey-redo">다시 하기</button>' +
        '<button type="button" class="btn ghost" data-nav="result">내 결과 보기</button>' +
        '<button type="button" class="btn ghost" data-nav="deck">소개팅 카드로</button></div></section>';
}

// ---------- 내 위치 변경 (마이페이지와 같은 위치·거리 칸) ----------
function locationBlockHtml(p) {
    if (!p.loc) p.loc = DEFAULT_LOC;
    return '<p class="q-desc">선택한 위치: <b id="loc-name">' + esc(p.loc.name) + '</b></p>' +
        (window.CONFIG && window.CONFIG.kakaoKey ?
            '<div class="loc-search"><input type="text" id="loc-query" placeholder="주소나 장소 검색 (예: 부경대학교)"><button type="button" class="btn ghost" id="loc-find">찾기</button></div>' +
            '<div id="map" class="map"></div><p class="q-desc">지도를 눌러 위치를 직접 고를 수도 있어요.</p>' : '') +
        '<button type="button" class="btn ghost" id="use-loc">지금 내 위치 쓰기</button>' +
        '<label class="field inline">만나러 갈 수 있는 거리 <select id="mp-km">' + [5, 10, 20, 40].map(function (k) {
            return '<option value="' + k + '"' + (p.maxKm === k ? ' selected' : '') + '>' + k + 'km</option>';
        }).join('') + '</select></label>' +
        '<p class="near" id="near-count">' + nearText() + '</p>';
}
function bindLocationBlock() {
    var km = document.getElementById('mp-km');
    if (km) km.onchange = function () {
        state.profile.maxKm = +this.value;
        save('profile', state.profile);
        document.getElementById('near-count').innerHTML = nearText();
        state.ranked = [];
    };
    initLocationMap();
}
function renderLocation() {
    var u = me();
    if (!state.profile.maxKm) state.profile.maxKm = 20;
    app.innerHTML = '<section class="screen"><p class="part">내 위치 변경</p><h1>어디서 출발하나요?</h1>' +
        '<p class="q-desc">카드의 거리, 보호소 지도, 입양 후 가까운 곳이 모두 이 위치를 기준으로 바뀌어요.' + (u ? '' : ' 로그인하지 않으면 이 화면을 닫을 때까지만 쓰여요.') + '</p>' +
        locationBlockHtml(state.profile) +
        '<div class="row-btns"><button type="button" class="btn" data-nav="deck">소개팅 카드로</button><button type="button" class="btn ghost" data-nav="map">보호소 지도로</button></div></section>';
    bindLocationBlock();
}

// ---------- 입양 가이드: 처음 입양하는 사람을 위한 준비와 보호소에 물어볼 질문 ----------
var GUIDE = [
    ['보호소에 물어보면 좋은 질문', [
        '건강: 지금 앓는 병이나 치료 중인 것, 접종·중성화 여부, 먹는 약이 있나요?',
        '성격: 사람·아이·다른 동물을 만났을 때 어떻게 행동하나요? 무서워하는 것이 있나요?',
        '생활: 하루 산책은 얼마나, 배변은 어디서 하나요? 혼자 있을 때는 어떤가요?',
        '먹는 것: 지금 먹는 사료와 양, 간식, 피해야 할 음식이 있나요?',
        '절차: 입양 신청서, 상담·교육, 데려가는 날 필요한 준비물과 비용은요?',
        '입양 후: 적응이 어려울 때 연락해도 되나요? 지자체 입양비 지원을 받을 수 있나요?'
    ]],
    ['처음 만나러 갈 때', [
        '같이 살 가족과 함께 가요. 다른 동물이 있다면 만나게 해도 되는지 먼저 물어봐요',
        '바로 안거나 만지기보다 아이가 먼저 냄새를 맡고 다가오게 기다려요',
        '한 번 만나고 정하기 어렵다면 다시 방문해도 되는지 물어봐요'
    ]],
    ['데려오는 날 준비물', [
        '이동장(캐리어)이나 목줄·하네스, 인식표',
        '보호소에서 먹던 사료 조금 (갑자기 바꾸면 배탈이 날 수 있어요)',
        '물그릇·밥그릇, 배변 패드나 고양이 모래, 조용한 잠자리',
        '보호소에서 받은 접종·진료 기록'
    ]],
    ['데려온 뒤 주의할 점', [
        '어린 아이나 보호소에서 지낸 아이는 자주 안고 쓰다듬으면 스트레스를 받을 수 있어요. 스트레스가 쌓이면 밥을 안 먹거나 설사·구토를 하는 등 건강에도 좋지 않아요',
        '안거나 쓰다듬는 것은 아이가 먼저 다가올 때 짧게 해 주세요. 피하거나 몸을 웅크리면 그만해요',
        '어린아이가 있다면 아이가 동물을 안고 다니지 않게, 자는 동물을 깨우지 않게 알려 주세요',
        '처음 며칠은 문과 창문을 꼭 닫아 주세요. 새 집에 오자마자 놀라서 나가 잃어버리는 일이 많아요. 산책할 때는 인식표를 달고 목줄을 단단히 매요',
        '목욕은 아이가 집에 익숙해진 뒤에 해요. 처음 며칠은 손님을 부르거나 여기저기 데리고 다니지 않아요',
        '사료는 한 번에 바꾸지 말고 1~2주에 걸쳐 조금씩 섞어 바꿔요',
        '초콜릿·포도·양파·자일리톨은 개와 고양이에게 위험해요. 사람 음식은 주지 않아요',
        '하루 넘게 밥을 안 먹거나, 설사·구토가 계속되거나, 기운이 없으면 바로 동물병원에 가요',
        '원래 키우던 동물이 있다면 처음에는 공간을 나누고, 냄새부터 천천히 익히게 해요'
    ]]
];
function renderGuide() {
    app.innerHTML = '<section class="screen"><p class="part">입양 가이드</p><h1>처음 입양한다면</h1>' +
        '<p class="q-desc">보호소에 물어보면 좋은 질문과 첫 만남, 데려오는 날 준비물을 모았어요. 입양 전에 나를 돌아보는 질문은 사전 질문지에 있어요. 아이마다 다르니, 보호소가 알려 주는 내용을 가장 먼저 따르세요.</p>' +
        GUIDE.map(function (g, gi) {
            return '<h2>' + g[0] + '</h2><ul class="guide-list' + (gi === 0 ? ' ask' : '') + '">' + g[1].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>';
        }).join('') +
        '<p class="q-desc">더 궁금한 점은 커뮤니티에 질문으로 남기거나, 매칭 창의 전화하기로 보호소에 직접 물어보세요.</p>' +
        '<div class="row-btns"><button type="button" class="btn ghost" data-nav="community">커뮤니티</button><button type="button" class="btn ghost" data-nav="plan">첫 30일 플랜</button></div></section>';
}

// ---------- 웹사이트 정보 ----------
function renderAbout() {
    var weights = [
        ['활동량', 30, '산책 시간 ↔ 활발·차분', '반환 이유 1위 행동 문제 36.1%'],
        ['다른 동물', 25, '키우는 동물 ↔ 다른 동물과 잘 지냄', '반환 이유 2위 기존 동물과 안 맞음 18.3%'],
        ['외출 시간', 20, '혼자 두는 시간 ↔ 나이·혼자 있기 힘들어함', '행동 문제 + 시간 부족 4.2%'],
        ['키운 경험', 15, '처음 키우는지 ↔ 건강·활동량', '기대와 다름 7.4% + 책임 부담 3.0%'],
        ['집 형태', 5, '원룸·아파트·마당 ↔ 크기', '집이 좁음·너무 큼 2.7%'],
        ['원하는 상대', 5, '원하는 크기·성격', '사용자 선호']
    ];
    app.innerHTML = '<section class="screen about"><p class="part">웹사이트 정보</p><h1>유기동물 소개팅</h1>' +
        '<p>딱딱한 입양 공고 대신, 소개팅처럼 내 생활에 맞는 보호소 아이를 소개받는 웹사이트예요. 만남은 가볍게, 입양은 신중하게.</p>' +
        '<h2>이용 순서</h2><ol class="steps">' +
        '<li><b>회원가입·로그인</b> · 입양 희망자 또는 보호소 담당자. 커뮤니티에는 닉네임만 보여요</li>' +
        '<li><b>사전 질문지</b> · 비용·가족 동의·이사 계획(준비 확인)과 생활, 원하는 상대, 거리</li>' +
        '<li><b>준비 결과</b> · 준비가 덜 된 항목과 첫해 비용 예상. 준비가 돼야 좋아요가 열려요</li>' +
        '<li><b>소개팅 카드</b> · 매칭 점수가 높은 순서로, AI가 공고 내용만으로 쓴 자기소개와 함께</li>' +
        '<li><b>좋아요 · 매칭</b> · 하루 3번. 보호소에 입양 관심을 보내면 보호소가 연락해요</li>' +
        '<li><b>보호소 방문 · 입양</b> · 상담과 계약은 보호소에서</li>' +
        '<li><b>첫 30일 플랜과 만족도</b> · 날짜별 할 일, 만족도는 매칭 점수 검증에 쓰여요</li></ol>' +
        '<h2>매칭 점수 기준 (100점)</h2><p class="q-desc">내 설문 답과 아이의 공고를 항목마다 비교해요. 배점은 입양됐다가 보호소로 돌아온 개 1,627마리의 반환 이유 비율을 따랐어요 (Powell 외, Scientific Reports 2021). 입양 성공 확률은 아니에요.</p>' +
        '<table class="band-table about-table"><tr><th>항목</th><th>배점</th><th>비교</th><th>근거</th></tr>' + weights.map(function (w) {
            return '<tr><td>' + w[0] + '</td><td><b>' + w[1] + '</b></td><td>' + w[2] + '</td><td class="q-desc">' + w[3] + '</td></tr>';
        }).join('') + '</table>' +
        '<h2>준비 확인</h2><p>매달 비용·가족 동의·처음 비용·병원비·이사 계획을 점수로 봐요. 80점 이상이고 매달 비용·가족 동의를 갖춰야 좋아요가 열리고, 50점 미만이면 준비할 것만 안내해요. 점수는 보여 주지 않고 부족한 항목만 알려 줘요.</p>' +
        '<h2>AI 자기소개</h2><p>Gemini가 공고 내용만으로 써요. 공고에 없는 성격·건강·숫자가 있거나 공고의 건강 정보를 빠뜨리면 버리고, 공고 문장으로 만든 소개를 대신 보여 줘요. 보호소 줄임말은 쉬운 말로 풀고, 공고 원문 옆에 뜻을 달아요.</p>' +
        '<h2>보호소 확인 절차</h2><p>보호소 담당자는 가입 후 확인 대기 상태예요. 운영자가 공공데이터에 나온 보호소 대표 전화로 담당자를 확인한 뒤 승인해요. 승인 전에는 입양 희망자 이름·연락처를 볼 수 없어요.</p>' +
        '<h2>개인정보</h2><ul class="fit">' +
        '<li><b>닉네임과 실명:</b> 커뮤니티에는 닉네임만, 실명은 내가 입양 관심을 보낸 보호소에만 보여요</li>' +
        '<li><b>이 기기에 계정별로:</b> 사전 질문지 답, 좋아요, 첫 30일 플랜</li>' +
        '<li><b>서버에 (가입했을 때):</b> 계정(이메일·이름·연락처, 비밀번호는 해시로만), 보낸 입양 관심, 쓴 글, 만족도</li>' +
        '<li><b>보호소에 보이는 것:</b> 내가 입양 관심을 보낸 보호소에만 이름·설문 요약·메시지, 동의했을 때만 연락처</li>' +
        '<li><b>만족도 통계:</b> 개인 정보 없이 점수 구간별 평균만 공개</li></ul>' +
        '<h2>데이터 출처</h2><ul class="fit">' +
        '<li>농림축산식품부 농림축산검역본부: 구조동물 조회, 동물보호센터 정보, 반려동물 등록대행업체 (공공데이터포털)</li>' +
        '<li>한국문화정보원: 반려동물 동반 가능 문화시설 (동물병원)</li>' +
        '<li>카카오맵 (지도·주소), Google Gemini (자기소개)</li>' +
        '<li>농림축산식품부 반려동물 양육현황·동물병원 진료비 조사, 동물복지 국민의식조사 (비용·파양 이유)</li></ul>' +
        '<p class="source-note">권은빈 · AX웹프로그래밍 Fall 2026 · 국립부경대학교 기말 프로젝트</p></section>';
}

// ---------- 보호소 담당자 기능 안내 (누구나 볼 수 있는 예시 화면) ----------
function renderShelterGuide() {
    var u = me();
    app.innerHTML = '<section class="screen"><p class="part">보호소 담당자 기능 안내</p><h1>보호소 담당자는 이렇게 써요</h1>' +
        '<p class="q-desc">아래 화면은 <b>예시</b>예요. 실제 화면은 보호소 담당자로 가입해 확인을 받은 뒤 메뉴의 "보호소 담당자"에서 열려요.</p>' +
        '<h2>가입과 확인</h2><ol class="steps">' +
        '<li>회원가입에서 <b>보호소 담당자</b>를 고르고, 공고 목록에서 보호소를 골라요</li>' +
        '<li><b>확인 대기</b>: 입양 희망자가 몇 명인지만 보여요</li>' +
        '<li>운영자가 공공데이터의 <b>보호소 대표 전화</b>로 담당자를 확인하고 승인해요</li>' +
        '<li>승인되면 아래 세 화면을 모두 쓸 수 있어요</li></ol>' +
        '<h2>① 입양 희망자</h2><p class="q-desc">좋아요를 누르고 "보호소에 입양 관심 보내기"를 한 사람이 모여요. 진행 상태를 바꾸면 입양 희망자 화면에도 바로 보여요.</p>' +
        '<article class="request example"><span class="example-tag">예시</span>' +
        '<div class="request-head"><span class="thumb"></span><div><p class="request-animal">믹스견 · 3살 · 암컷</p><p class="q-desc">공고번호 · 2026.12.09 신청</p></div></div>' +
        '<p><b>입양 희망자 이름</b> · 이메일 · 연락처 <small class="q-desc">(입양 희망자가 동의했을 때만)</small></p>' +
        '<p>매칭 점수 <b>86점</b> · 준비 확인 <b>준비됨</b> · 보호소까지 약 5.7km</p>' +
        '<p class="q-desc">입양 목적 · 아파트 · 외출 6시간 · 산책 30분~1시간 · 처음 키워요</p>' +
        '<details><summary>준비 확인 답 보기</summary><ul class="fit"><li>매달 비용: 여유 있게 낼 수 있어요</li><li>가족 동의·알레르기: 모두 동의했고 알레르기도 없어요</li></ul></details>' +
        '<blockquote>주말에 가족과 함께 방문하고 싶어요</blockquote>' +
        '<label class="field inline">진행 상태 <select disabled><option>새 신청 → 연락함 → 방문함 → 입양함 / 종료</option></select></label></article>' +
        '<h2>② 성격 궁금해요</h2><p class="q-desc">성격 정보가 없는 카드에서 사용자가 "성격 궁금해요"를 누르면 아이별로 몇 명이 궁금해하는지 모여요. 누가 눌렀는지는 보내지 않아요.</p>' +
        '<article class="request example"><span class="example-tag">예시</span><p><b>믹스견</b> · 2살 · <b class="count">5명</b>이 궁금해해요 <span class="link">성격 입력</span></p></article>' +
        '<h2>③ 성격 입력</h2><p class="q-desc">담당자가 아는 성격을 고르고 메모를 남기면, 카드에 "보호소 작성"으로 공고 문구보다 먼저 보이고 매칭 점수 계산에도 쓰여요.</p>' +
        '<article class="request example"><span class="example-tag">예시</span><div class="chips small"><span class="chip on">차분함</span><span class="chip on">아이와 잘 지냄</span><span class="chip">활발함</span><span class="chip">짖음 많음</span></div>' +
        '<p class="shelter-memo"><b>보호소 메모</b> 산책할 때 줄을 잘 따라요</p></article>' +
        '<div class="nav">' + (u && u.admin ? '<button type="button" class="btn" data-nav="admin">관리자 · 실제 보호소 화면 보기</button>' :
            (u ? '' : '<button type="button" class="btn" id="guide-signup">보호소 담당자로 가입하기</button>')) + '</div></section>';
    var g = document.getElementById('guide-signup');
    if (g) g.onclick = function () { renderAuth('signup', null, 'shelter', 'shelter-guide'); };
}

// ---------- 관리자: 보호소 승인, 보호소 화면 들여다보기 ----------
function renderAdmin() {
    var u = me();
    if (!u || !u.admin) { app.innerHTML = '<section class="screen"><p class="form-error">관리자만 볼 수 있어요.</p></section>'; return; }
    state.viewAs = null;
    app.innerHTML = '<section class="screen"><p class="part">관리자</p><h1>보호소 승인</h1>' +
        '<p class="q-desc">공공데이터에 나온 보호소 <b>대표 전화</b>로 연락해 가입한 담당자가 맞는지 확인한 뒤 승인하세요. 가입자가 적은 전화번호가 아니라 공고의 번호로 확인해야 해요.</p>' +
        '<div id="admin-list"><p class="q-desc">불러오는 중…</p></div>' +
        '<h2>보호소 화면 보기 (읽기 전용)</h2><p class="q-desc">어느 보호소든 담당자에게 보이는 화면을 그대로 볼 수 있어요.</p>' +
        '<input type="text" id="view-q" class="field-input" placeholder="보호소 이름이나 지역"><div class="pick-list" id="view-list"></div></section>';
    function drawView() {
        var q = document.getElementById('view-q').value.trim();
        document.getElementById('view-list').innerHTML = shelterOptions().filter(function (s) { return !q || (s.name + s.addr).indexOf(q) >= 0; }).slice(0, 6).map(function (s) {
            return '<button type="button" class="pick" data-view="' + esc(s.key) + '"><b>' + esc(s.name) + '</b><small>' + esc(s.addr) + ' · 공고 ' + s.n + '건</small></button>';
        }).join('');
    }
    document.getElementById('view-q').oninput = drawView;
    drawView();
    app.querySelector('#view-list').onclick = function (e) {
        var b = e.target.closest('[data-view]');
        if (b) { state.viewAs = b.dataset.view; setHere('shelter-interests'); renderShelter('interests'); }
    };
    api('GET', '/api/admin/shelters').then(function (rows) {
        var box = document.getElementById('admin-list');
        if (!box) return;
        if (!rows.length) { box.innerHTML = '<p class="q-desc">가입한 보호소 담당자가 아직 없어요.</p>'; return; }
        box.innerHTML = rows.map(function (r) {
            var pet = state.pets.find(function (p) { return shelterKeyOf(p) === r.shelterKey; });
            var tel = pet ? pet.careTel : '';
            return '<article class="request" data-id="' + r.id + '">' +
                '<p class="request-animal">' + esc(r.shelterName) + ' <span class="status s-' + (r.verified === 1 ? 'adopted' : (r.verified === -1 ? 'new' : 'contacted')) + '">' + verifyText(r.verified) + '</span></p>' +
                '<p>담당자 <b>' + esc(r.name) + '</b> · ' + esc(r.email) + (r.phone ? ' · ' + esc(r.phone) : '') + ' · ' + dateText(r.createdAt) + ' 가입</p>' +
                '<p>공공데이터 대표 전화: ' + (tel ? '<a href="tel:' + esc(tel.replace(/[^\d+]/g, '')) + '"><b>' + esc(tel) + '</b></a>' : '<span class="q-desc">지금 공고에서 찾지 못함 (보호소 정보에서 확인)</span>') + '</p>' +
                (r.note ? '<p class="q-desc">확인 기록: ' + esc(r.note) + ' · ' + dateText(r.verifiedAt) + '</p>' : '') +
                '<label class="field">확인 메모<input type="text" class="a-note" maxlength="200" placeholder="예: 대표번호로 통화, OOO 팀장이 재직 확인"></label>' +
                '<div class="row-btns"><button type="button" class="btn" data-act="approve">승인</button><button type="button" class="btn ghost" data-act="reject">거절</button>' +
                '<button type="button" class="btn ghost" data-act="reset">대기로</button></div>' +
                '<button type="button" class="link" data-view="' + esc(r.shelterKey) + '">이 보호소 화면 보기</button></article>';
        }).join('');
        box.onclick = function (e) {
            var v = e.target.closest('[data-view]');
            if (v) { state.viewAs = v.dataset.view; setHere('shelter-interests'); renderShelter('interests'); return; }
            var b = e.target.closest('[data-act]');
            if (!b) return;
            var card = b.closest('[data-id]');
            api('POST', '/api/admin/shelters/' + card.dataset.id, { action: b.dataset.act, note: card.querySelector('.a-note').value })
                .then(function () { toast({ approve: '승인했어요', reject: '거절했어요', reset: '확인 대기로 돌렸어요' }[b.dataset.act]); renderAdmin(); })
                .catch(function (err) { toast(err.message); });
        };
    }).catch(function (e) { document.getElementById('admin-list').innerHTML = '<p class="form-error">' + esc(e.message) + '</p>'; });
}

renderSide();

// 사이드 메뉴가 머리줄 바로 아래에 붙도록 머리줄 높이를 잰다
function measureTop() {
    var top = document.querySelector('.top');
    if (top) document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px');
}
window.addEventListener('resize', measureTop);
measureTop();


// ---------- 뒤로 가기 ----------
// 화면이 바뀔 때마다 지나온 화면을 쌓아 두고, "← 뒤로"를 누르면 하나씩 되돌아간다
state.history = [];
function setHere(key) {
    if (state.navKey && key !== state.navKey && !state.goingBack) {
        state.history.push(state.navKey);
        if (state.history.length > 30) state.history.shift();
    }
    state.navKey = key;
    state.subScreen = false;
    if (typeof markSide === 'function') markSide(key);
}
function goBack() {
    // 글 보기·글쓰기 같은 아래 화면이면 그 위 화면으로
    if (state.subScreen) { state.subScreen = false; state.goingBack = true; navTo(state.navKey); state.goingBack = false; return; }
    var key;
    do { key = state.history.pop(); }
    while (key && (key === state.navKey || key === 'login' || key === 'signup' || (key === 'deck' && !surveyDone())));
    state.goingBack = true;
    if (key && key.indexOf('shelter') === 0 && key !== 'shelter-guide') openShelter(key.replace('shelter-', '')), state.navKey = key, markSide(key);
    else navTo(key || 'home');
    state.goingBack = false;
}
// 처음 화면이 아니면 화면 맨 위에 "← 뒤로"를 붙인다 (자기 뒤로 버튼이 있는 화면은 그대로)
new MutationObserver(function () {
    var screen = app.querySelector('.screen');
    if (!screen || state.navKey === 'home' || screen.querySelector('.back, [data-back]')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'link back';
    b.setAttribute('data-back', '');
    b.textContent = '← 뒤로';
    screen.insertBefore(b, screen.firstChild);
}).observe(app, { childList: true });
document.addEventListener('click', function (e) { if (e.target.closest('[data-back]')) goBack(); });
