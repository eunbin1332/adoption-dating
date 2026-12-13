// 회원가입·로그인, 보호소 화면, 입양 관심 보내기, 커뮤니티, 만족도, 첫 30일 플랜
// 서버는 worker/api.js (Cloudflare Workers + D1). 사전 질문지·카드·내 매칭은 로그인한 입양 희망자만 쓴다 (설문·좋아요는 계정마다 이 기기에 저장).

var API_URL = 'https://adoption-dating-api.eunbin1332.workers.dev';
var auth = load('auth'); // { token, user }

var STATUS_TEXT = { new: '새 신청', contacted: '연락함', visited: '방문함', adopted: '입양함', closed: '종료' };
var STAGE_TEXT = { contacted: '보호소와 연락함', visited: '만나 봄', adopted: '입양함', gave_up: '입양 안 하기로 함' };
var KIND_TEXT = { review: '입양 후기', question: '질문', free: '자유' };
var KIND_DESC = {
    all: '입양 후기, 입양 전 질문, 자유 이야기를 모두 보여요.',
    review: '입양한 아이와의 첫날, 첫 주, 한 달 이야기. 처음 입양하는 사람에게 가장 도움이 돼요.',
    question: '입양 전에 궁금한 점을 물어보세요. 먼저 입양한 사람이 답해 줄 수 있어요.',
    free: '반려 생활, 보호소 봉사, 사진 이야기 등 자유롭게 남겨요.'
};
var KIND_EMPTY = {
    all: '아직 글이 없어요. 첫 이야기를 남겨 주세요.',
    review: '아직 입양 후기가 없어요. 아이를 데려온 날의 이야기를 첫 후기로 남겨 주세요.',
    question: '아직 질문이 없어요. 입양 가이드에 없는 궁금한 점을 물어보세요.',
    free: '아직 자유 글이 없어요.'
};
var KIND_HINT = {
    review: '어떤 아이를 만났나요? 첫 주에 어려웠던 점과 도움이 된 것을 적어 주세요.',
    question: '입양 전에 궁금한 점을 적어 주세요. (예: 처음 키우는데 성견이 괜찮을까요?)',
    free: '자유롭게 적어 주세요.'
};

// ---------- 서버 ----------
function apiUrl() { return (window.CONFIG && window.CONFIG.apiUrl) || API_URL; }
function api(method, path, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (auth) headers.Authorization = 'Bearer ' + auth.token;
    return fetch(apiUrl() + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
        .then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                if (res.status === 401 && auth && path !== '/api/login') setAuth(null); // 로그인이 끝났으면 풀어 준다
                if (!res.ok) throw new Error(data.error || '서버에 연결하지 못했어요');
                return data;
            });
        }, function () { throw new Error('서버에 연결하지 못했어요. 인터넷을 확인해 주세요'); });
}
function me() { return auth ? auth.user : null; }
function setAuth(a) {
    auth = a;
    save('auth', a);
    state.myInterests = null;
    state.mySurveys = null;
    state.viewAs = null;
    reloadUserState();
    renderTopNav();
}
// 사용자가 로그아웃을 눌렀을 때: 한 번 더 묻는다
function askLogout() {
    if (window.confirm('로그아웃할까요?')) logout();
}
function logout() {
    api('POST', '/api/logout').catch(function () { /* 토큰은 어차피 지운다 */ });
    setAuth(null);
    toast('로그아웃했어요');
    navTo('home');
}
// 로그인이 필요한 일: 로그인돼 있으면 바로, 아니면 로그인 화면을 거쳐서 한다
function requireLogin(role, then) {
    var u = me();
    if (u && (!role || u.role === role)) { then(); return; }
    if (u) { toast(role === 'shelter' ? '보호소 계정으로 로그인해 주세요' : '입양 희망자 계정으로 로그인해 주세요'); return; }
    renderAuth('login', then, role);
}
function clientId() {
    var id = load('client');
    if (!id) { id = 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36); save('client', id); }
    return id;
}
// 관리자가 어느 보호소 화면을 들여다보는 중이면 그 보호소 번호 (읽기 전용)
function asQ() { return state.viewAs ? '?as=' + encodeURIComponent(state.viewAs) : ''; }
function shelterKeyOf(pet) { return (pet.raw && pet.raw.careRegNo) || pet.careNm; }
function dateText(s) { return s ? s.slice(0, 10).replace(/-/g, '.') : ''; }

// ---------- 머리줄 ----------
function renderTopNav() {
    var nav = document.getElementById('top-nav');
    if (!nav) return;
    var u = me();
    nav.innerHTML = '<button type="button" class="nav-link strong" data-go="' + (u ? 'account' : 'login') + '">' + (u ? esc(u.nickname || u.name) : '로그인') + '</button>';
    if (typeof renderSide === 'function') renderSide();
}
document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]');
    if (!b) return;
    navTo(b.dataset.go);
});

// ---------- 로그인·회원가입 ----------
function shelterOptions() {
    var seen = {};
    state.pets.forEach(function (p) {
        var key = shelterKeyOf(p);
        if (!key) return;
        if (!seen[key]) seen[key] = { key: key, name: p.careNm, addr: p.careAddr, n: 0 };
        seen[key].n++;
    });
    return Object.keys(seen).map(function (k) { return seen[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ko'); });
}

function renderAuth(mode, then, role, backTo) {
    var signup = mode === 'signup';
    var picked = { role: role || 'adopter', shelter: null };
    // 뒤로: 로그인 화면을 메뉴로 열었으면 그 전 화면, 다른 화면에서 로그인이 필요해 왔으면 그 화면
    if (backTo === undefined) backTo = state.navKey === 'login' || state.navKey === 'signup' ? (state.prevNav || 'home') : (state.navKey || 'home');
    app.innerHTML = '<section class="screen">' +
        '<button type="button" class="link back" id="f-back">← 뒤로</button>' +
        '<div class="tabs"><button type="button" class="tab' + (signup ? '' : ' on') + '" id="tab-login">로그인</button>' +
        '<button type="button" class="tab' + (signup ? ' on' : '') + '" id="tab-signup">회원가입</button></div>' +
        '<h1>' + (signup ? '회원가입' : '로그인') + '</h1>' +
        (then && role === 'adopter' && !signup ? '<p class="lock-note">사전 질문지·소개팅 카드·내 매칭은 로그인한 뒤에 쓸 수 있어요. 로그인하면 바로 이어서 열려요.</p>' : '') +
        (signup ? '<p class="q-desc">사전 질문지·소개팅 카드·내 매칭, 보호소에 입양 관심 보내기, 커뮤니티 글쓰기와 만족도는 로그인한 뒤에 쓸 수 있어요. 둘러보기(보호소 지도·커뮤니티 읽기·웹사이트 정보)는 로그인 없이 돼요.</p>' +
            '<p class="q-label">어떤 계정인가요?</p><div class="chips" id="role-chips">' +
            '<button type="button" class="chip" data-role="adopter">입양 희망자</button><button type="button" class="chip" data-role="shelter">보호소 담당자</button></div>' : '') +
        '<label class="field">이메일<input type="email" id="f-email" autocomplete="email" maxlength="120"></label>' +
        '<label class="field">비밀번호' + (signup ? ' (8자 이상)' : '') + '<input type="password" id="f-pw" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" maxlength="200"></label>' +
        (signup ?
            '<label class="field">닉네임 (2~12자)<input type="text" id="f-nick" maxlength="12" autocomplete="nickname" placeholder="커뮤니티에 보이는 이름"></label>' +
            '<label class="field" id="name-label">이름 (실명)<input type="text" id="f-name" maxlength="40" autocomplete="name"></label>' +
            '<p class="q-desc">커뮤니티에는 닉네임만 보여요. 실명은 내가 입양 관심을 보낸 보호소에만 보여요.</p>' +
            '<label class="field">연락처 (선택)<input type="tel" id="f-phone" maxlength="30" autocomplete="tel" placeholder="보호소에 연락처를 보내는 데 동의했을 때만 보여요"></label>' +
            '<div id="shelter-pick" hidden>' +
            '<p class="q-label">어느 보호소인가요?</p><input type="text" id="f-shelter-q" class="field-input" placeholder="보호소 이름이나 지역으로 찾기">' +
            '<div class="pick-list" id="shelter-list"></div>' +
            '<div class="verify-note"><b>보호소 확인 절차</b><ol>' +
            '<li>지금 공고에 올라온 보호소 중에서 골라 가입해요.</li>' +
            '<li>가입하면 <b>확인 대기</b> 상태가 돼요. 이때는 입양 희망자가 몇 명인지만 보이고, 이름·연락처는 보이지 않아요.</li>' +
            '<li>운영자가 공공데이터에 나온 <b>보호소 대표 전화</b>로 연락해 담당자가 맞는지 확인해요.</li>' +
            '<li>확인되면 승인돼서 입양 희망자 정보와 성격 입력이 카드에 보여요.</li></ol></div></div>' : '') +
        '<p class="form-error" id="f-error" role="alert"></p>' +
        '<div class="nav"><button type="button" class="btn" id="f-submit">' + (signup ? '가입하기' : '로그인') + '</button></div></section>';

    document.getElementById('tab-login').onclick = function () { renderAuth('login', then, role, backTo); };
    document.getElementById('tab-signup').onclick = function () { renderAuth('signup', then, role, backTo); };
    document.getElementById('f-back').onclick = function () { navTo(backTo); };

    function setRole(r) {
        picked.role = r;
        document.querySelectorAll('#role-chips .chip').forEach(function (c) { c.classList.toggle('on', c.dataset.role === r); });
        document.getElementById('shelter-pick').hidden = r !== 'shelter';
        document.getElementById('name-label').firstChild.textContent = r === 'shelter' ? '담당자 실명' : '이름 (실명)';
        if (r === 'shelter') drawShelters();
    }
    function drawShelters() {
        var q = (document.getElementById('f-shelter-q').value || '').trim();
        var list = shelterOptions().filter(function (s) { return !q || (s.name + ' ' + s.addr).indexOf(q) >= 0; }).slice(0, 8);
        document.getElementById('shelter-list').innerHTML = list.length ? list.map(function (s) {
            return '<button type="button" class="pick' + (picked.shelter && picked.shelter.key === s.key ? ' on' : '') + '" data-key="' + esc(s.key) + '">' +
                '<b>' + esc(s.name) + '</b><small>' + esc(s.addr) + ' · 공고 ' + s.n + '건</small></button>';
        }).join('') : '<p class="q-desc">찾는 보호소가 없어요.</p>';
    }
    if (signup) {
        document.getElementById('role-chips').onclick = function (e) { var c = e.target.closest('[data-role]'); if (c) setRole(c.dataset.role); };
        document.getElementById('f-shelter-q').oninput = drawShelters;
        document.getElementById('shelter-list').onclick = function (e) {
            var b = e.target.closest('.pick');
            if (!b) return;
            picked.shelter = shelterOptions().find(function (s) { return s.key === b.dataset.key; });
            drawShelters();
        };
        setRole(picked.role);
    }

    function submit() {
        var err = document.getElementById('f-error');
        var body = { email: document.getElementById('f-email').value, password: document.getElementById('f-pw').value };
        if (signup) {
            body.role = picked.role;
            body.name = document.getElementById('f-name').value;
            body.nickname = document.getElementById('f-nick').value;
            body.phone = document.getElementById('f-phone').value;
            if (picked.role === 'shelter') {
                if (!picked.shelter) { err.textContent = '보호소를 골라 주세요'; return; }
                body.shelterKey = picked.shelter.key;
                body.shelterName = picked.shelter.name;
            }
        }
        var btn = document.getElementById('f-submit');
        btn.disabled = true;
        err.textContent = '';
        api('POST', signup ? '/api/signup' : '/api/login', body).then(function (res) {
            setAuth(res);
            toast(signup && res.user.role === 'shelter' ? '가입했어요. 보호소 확인을 기다리는 중이에요' : (signup ? '가입했어요. ' : '') + (res.user.nickname || res.user.name) + '님 반가워요');
            if (then && (!role || res.user.role === role)) then();
            else if (res.user.role === 'shelter') navTo('shelter');
            else navTo(backTo);
        }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
    }
    document.getElementById('f-submit').onclick = submit;
    app.querySelectorAll('input[type=email], input[type=password]').forEach(function (i) {
        i.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    });
}

// 마이페이지: 내 정보(이름·연락처), 내 위치와 거리, 사전 질문지 다시 하기, 로그아웃, 회원탈퇴
function renderAccount() {
    var u = me();
    if (!u) { renderAuth('login'); return; }
    var adopter = u.role === 'adopter';
    var p = state.profile;
    if (adopter && !p.loc) p.loc = DEFAULT_LOC;
    app.innerHTML = '<section class="screen mypage"><p class="part">마이페이지</p><h1>' + esc(u.nickname || u.name) + '님</h1>' +
        '<dl class="account"><dt>계정</dt><dd>' + (adopter ? '입양 희망자' : '보호소 담당자') + (u.admin ? ' · 관리자' : '') + '</dd>' +
        '<dt>이메일</dt><dd>' + esc(u.email) + '</dd>' +
        (adopter ? '' : '<dt>보호소</dt><dd>' + esc(u.shelterName) + '</dd><dt>확인</dt><dd>' + verifyText(u.verified) + '</dd>') + '</dl>' +

        '<h2>내 정보</h2>' +
        '<label class="field">닉네임 <small class="q-desc">(커뮤니티에 보여요)</small><input type="text" id="mp-nick" maxlength="12" value="' + esc(u.nickname || '') + '"></label>' +
        '<label class="field">이름 (실명) <small class="q-desc">(입양 관심을 보낸 보호소에만 보여요)</small><input type="text" id="mp-name" maxlength="40" value="' + esc(u.name) + '"></label>' +
        '<label class="field">연락처<input type="tel" id="mp-phone" maxlength="30" value="' + esc(u.phone || '') + '" placeholder="예: 010-1234-5678"></label>' +
        '<p class="q-desc">연락처는 보호소에 입양 관심을 보낼 때 "연락해도 좋아요"에 동의한 경우에만 그 보호소에 보여요.</p>' +
        '<button type="button" class="btn ghost" id="mp-save">내 정보 저장</button>' +

        (adopter ?
            '<h2>내 위치와 거리</h2>' +
            locationBlockHtml(p) +

            '<h2>사전 질문지</h2>' +
            '<p class="q-desc">' + (surveyDone() ? '질문지를 끝냈어요. 생활이나 준비 상황이 바뀌면 다시 답해 주세요. 매칭 점수와 좋아요 가능 여부가 새 답으로 바뀌어요.' : '아직 질문지를 끝내지 않았어요. 끝내야 소개팅 카드가 열려요.') + '</p>' +
            '<div class="row-btns"><button type="button" class="btn ghost" data-nav="' + (surveyDone() ? 'survey-redo' : 'survey') + '">' + (surveyDone() ? '사전 질문지 다시 하기' : '사전 질문지 하기') + '</button>' +
            (surveyDone() ? '<button type="button" class="btn ghost" data-nav="result">내 결과 보기</button>' : '') + '</div>' :
            '<div class="row-btns"><button type="button" class="btn" data-nav="shelter">보호소 화면</button></div>') +
        (u.admin ? '<button type="button" class="btn ghost" data-nav="admin">관리자 · 보호소 승인</button>' : '') +

        '<h2>계정</h2>' +
        '<button type="button" class="btn ghost" id="acc-logout">로그아웃</button>' +
        '<details class="danger"><summary>회원탈퇴</summary>' +
        '<p class="q-desc">탈퇴하면 계정과 함께 보낸 입양 관심, 쓴 글과 댓글, 만족도' + (adopter ? '' : ', 성격 메모') + '가 모두 지워지고 되돌릴 수 없어요. 이 기기에 저장된 사전 질문지 답·좋아요·플랜도 지워요.</p>' +
        '<label class="field">비밀번호 확인<input type="password" id="mp-pw" autocomplete="current-password" maxlength="200"></label>' +
        '<p class="form-error" id="mp-error" role="alert"></p>' +
        '<button type="button" class="btn danger-btn" id="mp-delete">탈퇴하기</button></details></section>';

    document.getElementById('acc-logout').onclick = askLogout;
    document.getElementById('mp-save').onclick = function () {
        api('PATCH', '/api/me', { nickname: document.getElementById('mp-nick').value, name: document.getElementById('mp-name').value, phone: document.getElementById('mp-phone').value }).then(function (r) {
            auth.user = r.user;
            save('auth', auth);
            renderTopNav();
            toast('내 정보를 저장했어요');
        }).catch(function (e) { toast(e.message); });
    };
    if (adopter) {
        bindLocationBlock();
    }
    document.getElementById('mp-delete').onclick = function () {
        var err = document.getElementById('mp-error');
        var pw = document.getElementById('mp-pw').value;
        if (!pw) { err.textContent = '비밀번호를 입력해 주세요'; return; }
        if (!window.confirm('정말 탈퇴할까요?\n계정과 보낸 입양 관심, 쓴 글과 댓글, 만족도가 모두 지워지고 되돌릴 수 없어요.')) return;
        var id = u.id;
        api('DELETE', '/api/me', { password: pw }).then(function () {
            // 이 기기에 남은 이 계정의 설문·좋아요·플랜도 지운다
            try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('sogaeting.u' + id + '.') === 0) localStorage.removeItem(k); }); } catch (e) { /* 무시 */ }
            setAuth(null);
            toast('탈퇴했어요. 그동안 고마웠어요');
            navTo('home');
        }).catch(function (e) { err.textContent = e.message; });
    };
}

// ---------- 입양 관심 보내기 (입양 희망자 → 보호소) ----------
function loadMine() {
    var u = me();
    if (!u || u.role !== 'adopter') return Promise.resolve();
    return Promise.all([api('GET', '/api/interests/mine'), api('GET', '/api/surveys/mine')]).then(function (r) {
        state.myInterests = {};
        r[0].forEach(function (i) { state.myInterests[i.animalId] = i; });
        state.mySurveys = {};
        r[1].forEach(function (s) { state.mySurveys[s.animalId] = s; });
    }).catch(function () { /* 서버가 안 되면 버튼만 보인다 */ });
}

var WALK_TEXT = ['30분 미만', '30분~1시간', '1시간 이상'];
function interestSummary(r) {
    var p = state.profile;
    var level = readinessLevel(p);
    return {
        matchScore: r.match.score,
        parts: r.match.parts.map(function (x) { return { label: x.label, got: x.got, max: x.max }; }),
        readiness: { like: '준비됨', view: '일부 준비 필요', guide: '준비 필요' }[level],
        ready: READY_ITEMS.map(function (it) { return { label: it.label, answer: p[it.key] }; }),
        care: CARE_ITEMS.filter(function (it) { return careShown(it, p); }).map(function (it) { return { label: it.label, answer: p[it.key] }; }),
        life: {
            purpose: p.purpose, house: p.house, awayHours: p.awayHours, walk: WALK_TEXT[p.walk],
            firstTime: p.firstTime ? '처음 키워요' : '키워 본 적 있어요', otherPet: p.otherPet
        },
        km: r.km === null ? null : Math.round(r.km * 10) / 10
    };
}
function animalSummary(pet) {
    return { kindName: pet.kindName, species: pet.species, age: pet.age, sex: pet.sex, kg: pet.kg, photo: pet.photo, careNm: pet.careNm, noticeNo: pet.raw.noticeNo || null };
}

// 매칭 창과 내 매칭에서: 보호소에 보내기 / 보낸 상태
function interestBoxHtml(r) {
    return '<div class="interest-box" data-id="' + esc(r.pet.id) + '"></div>';
}
function fillInterestBoxes(rows) {
    document.querySelectorAll('.interest-box').forEach(function (box) {
        var r = rows.find(function (x) { return x.pet.id === box.dataset.id; });
        if (r) drawInterest(box, r);
    });
}
function drawInterest(box, r) {
    var u = me();
    if (u && u.role === 'shelter') { box.innerHTML = ''; return; }
    var sent = state.myInterests && state.myInterests[r.pet.id];
    if (sent) {
        box.innerHTML = '<div class="sent"><p><b>보호소에 입양 관심을 보냈어요</b> · ' + dateText(sent.createdAt) + '</p>' +
            '<p>보호소 상태: <span class="status s-' + sent.status + '">' + STATUS_TEXT[sent.status] + '</span></p>' +
            '<button type="button" class="link" data-act="cancel">보낸 신청 취소</button></div>';
        box.querySelector('[data-act=cancel]').onclick = function () {
            api('DELETE', '/api/interests/' + sent.id).then(function () {
                delete state.myInterests[r.pet.id];
                toast('신청을 취소했어요');
                drawInterest(box, r);
            }).catch(function (e) { toast(e.message); });
        };
        return;
    }
    box.innerHTML = '<button type="button" class="btn" data-act="open">보호소에 입양 관심 보내기</button>' +
        '<p class="q-desc">보호소가 내 설문 요약과 메시지를 보고 연락할 수 있어요. 입양 신청은 아니에요.</p>';
    box.querySelector('[data-act=open]').onclick = function () {
        requireLogin('adopter', function () {
            loadMine().then(function () {
                // 로그인 화면을 거쳤으면 원래 화면으로 돌아와서 연다
                if (!document.body.contains(box)) { renderFeedback(); return; }
                if (state.myInterests && state.myInterests[r.pet.id]) { drawInterest(box, r); return; }
                drawInterestForm(box, r);
            });
        });
    };
}
function drawInterestForm(box, r) {
    var s = interestSummary(r);
    box.innerHTML = '<div class="interest-form">' +
        '<p class="fit-title">' + esc(r.pet.careNm) + '에 보내는 내용</p>' +
        '<ul class="fit"><li>실명: ' + esc(me().name) + '</li><li>매칭 점수 ' + s.matchScore + '점, 준비 확인: ' + s.readiness + '</li>' +
        '<li>생활: ' + esc([s.life.house, '외출 ' + s.life.awayHours + '시간', '산책 ' + s.life.walk, s.life.firstTime].join(' · ')) + '</li></ul>' +
        '<label class="field">보호소에 남길 말 (선택)<textarea id="i-msg" maxlength="500" rows="3" placeholder="예: 주말에 가족과 함께 방문하고 싶어요"></textarea></label>' +
        '<label class="check"><input type="checkbox" id="i-share"> 보호소가 내 이메일' + (me().phone ? '과 연락처' : '') + '를 보고 연락해도 좋아요</label>' +
        '<p class="form-error" id="i-error" role="alert"></p>' +
        '<div class="row-btns"><button type="button" class="btn" data-act="send">보내기</button><button type="button" class="btn ghost" data-act="back">취소</button></div></div>';
    box.querySelector('[data-act=back]').onclick = function () { drawInterest(box, r); };
    box.querySelector('[data-act=send]').onclick = function () {
        var btn = this;
        btn.disabled = true;
        api('POST', '/api/interests', {
            animalId: r.pet.id, shelterKey: shelterKeyOf(r.pet), animal: animalSummary(r.pet), summary: s,
            message: box.querySelector('#i-msg').value, shareContact: box.querySelector('#i-share').checked
        }).then(function () { return loadMine(); }).then(function () {
            toast('보호소에 보냈어요');
            drawInterest(box, r);
        }).catch(function (e) { box.querySelector('#i-error').textContent = e.message; btn.disabled = false; });
    };
}

// ---------- 성격 궁금해요 → 보호소에 모인다 (누가 눌렀는지는 보내지 않는다) ----------
function sendCurious(pet) {
    return api('POST', '/api/curious', { animalId: pet.id, shelterKey: shelterKeyOf(pet), clientId: clientId(), animal: animalSummary(pet) });
}

// ---------- 보호소 담당자가 쓴 성격 → 카드에 "보호소 작성"으로 ----------
function withNote(pet, note) {
    var q = normalizeAnimal(Object.assign({}, pet.raw, { shelterTags: note.tags }), new Date());
    q.lat = pet.lat;
    q.lng = pet.lng;
    q.shelterMemo = note.memo;
    return q;
}
function loadNotes() {
    return api('GET', '/api/notes').then(function (list) {
        state.notes = {};
        list.forEach(function (n) { state.notes[n.animalId] = n; });
        state.pets = state.pets.map(function (p) { return state.notes[p.id] ? withNote(p, state.notes[p.id]) : p; });
    }).catch(function () { state.notes = state.notes || {}; });
}

// ---------- 보호소 화면 ----------
function verifyText(v) { return v === 1 ? '승인됨' : (v === -1 ? '승인 거절' : '확인 대기'); }
function renderShelter(tab) {
    setHere(state.navKey && state.navKey.indexOf('shelter') === 0 ? state.navKey : 'shelter-' + tab);
    var u = me();
    var key = state.viewAs || u.shelterKey;
    var name = state.viewAs ? ((shelterOptions().find(function (x) { return x.key === key; }) || {}).name || key) : u.shelterName;
    var banner = state.viewAs ?
        '<p class="lock-note">관리자 보기 (읽기 전용) · 이 보호소 담당자에게 보이는 화면이에요. <button type="button" class="link" id="exit-view">관리자 화면으로</button></p>' :
        (u.verified === 1 ? '' : '<p class="lock-note">' + (u.verified === -1 ?
            '보호소 확인이 거절됐어요. 운영자에게 문의해 주세요.' :
            '<b>보호소 확인 대기 중</b> · 운영자가 공공데이터에 나온 보호소 대표 전화로 담당자를 확인한 뒤 승인해요. 승인 전에는 입양 희망자 이름·연락처가 보이지 않고, 적어 둔 성격은 승인 뒤에 카드에 보여요.') + '</p>');
    app.innerHTML = '<section class="screen"><p class="part">보호소 화면</p><h1>' + esc(name) + '</h1>' + banner +
        '<div class="tabs">' +
        '<button type="button" class="tab' + (tab === 'interests' ? ' on' : '') + '" data-tab="interests">입양 희망자</button>' +
        '<button type="button" class="tab' + (tab === 'curious' ? ' on' : '') + '" data-tab="curious">성격 궁금해요</button>' +
        '<button type="button" class="tab' + (tab === 'notes' ? ' on' : '') + '" data-tab="notes">성격 입력</button></div>' +
        '<div id="shelter-body"><p class="q-desc">불러오는 중…</p></div></section>';
    app.querySelector('.tabs').onclick = function (e) { var t = e.target.closest('[data-tab]'); if (t) renderShelter(t.dataset.tab); };
    var exit = document.getElementById('exit-view');
    if (exit) exit.onclick = function () { state.viewAs = null; navTo('admin'); };
    state.shelterTab = tab;
    if (typeof markSide === 'function') markSide('shelter-' + tab);
    var body = document.getElementById('shelter-body');
    var draw = { interests: drawShelterInterests, curious: drawShelterCurious, notes: drawShelterNotes }[tab];
    draw(body).catch(function (e) { body.innerHTML = '<p class="form-error">' + esc(e.message) + '</p>'; });
}

function drawShelterInterests(body) {
    return api('GET', '/api/shelter/interests' + asQ()).then(function (res) {
        if (res.verified !== 1) {
            body.innerHTML = '<p class="big-count">입양 관심 <b>' + res.count + '</b>건</p><p class="q-desc">보호소 확인이 끝나면 누가 보냈는지, 설문 요약과 메시지, 연락처(동의한 경우)를 볼 수 있어요.</p>';
            return;
        }
        var list = res.items;
        var readOnly = !!res.viewOnly;
        if (!list.length) { body.innerHTML = '<p class="q-desc">아직 입양 관심을 보낸 사람이 없어요. 사용자가 이 보호소 아이에게 좋아요를 누르고 "보호소에 입양 관심 보내기"를 하면 여기에 보여요.</p>'; return; }
        body.innerHTML = '<p class="q-desc">입양 희망자 ' + list.length + '명. 설문은 본인이 답한 내용이라, 상담에서 다시 확인해 주세요.</p>' + list.map(function (i) {
            var a = i.animal || {}, s = i.summary || {}, l = s.life || {};
            var contact = i.adopter.email ? esc(i.adopter.email) + (i.adopter.phone ? ' · ' + esc(i.adopter.phone) : '') : '연락처 비공개 (사용자가 동의하지 않음)';
            return '<article class="request">' +
                '<div class="request-head">' + (a.photo ? '<img src="' + esc(a.photo) + '" alt="" class="thumb">' : '<span class="thumb"></span>') +
                '<div><p class="request-animal">' + esc(a.kindName || '') + (a.age === null || a.age === undefined ? '' : ' · ' + (a.age === 0 ? '1살 미만' : a.age + '살')) + ' · ' + esc(a.sex || '') + '</p>' +
                '<p class="q-desc">' + (a.noticeNo ? esc(a.noticeNo) + ' · ' : '') + dateText(i.createdAt) + ' 신청</p></div></div>' +
                '<p><b>' + esc(i.adopter.name) + '</b> · ' + contact + '</p>' +
                '<p>매칭 점수 <b>' + esc(s.matchScore) + '점</b> · 준비 확인 <b>' + esc(s.readiness || '') + '</b>' + (s.km === null || s.km === undefined ? '' : ' · 보호소까지 약 ' + s.km + 'km') + '</p>' +
                '<p class="q-desc">' + esc([l.purpose, l.house, '외출 ' + l.awayHours + '시간', '산책 ' + l.walk, l.firstTime, '함께 사는 동물 ' + l.otherPet].filter(Boolean).join(' · ')) + '</p>' +
                '<details><summary>준비 확인 답 보기</summary><ul class="fit">' + (s.ready || []).concat(s.care || []).map(function (x) { return '<li>' + esc(x.label) + ': ' + esc(x.answer || '답 없음') + '</li>'; }).join('') + '</ul></details>' +
                (i.message ? '<blockquote>' + esc(i.message) + '</blockquote>' : '') +
                '<label class="field inline">진행 상태 <select data-id="' + i.id + '"' + (readOnly ? ' disabled' : '') + '>' + Object.keys(STATUS_TEXT).map(function (k) {
                    return '<option value="' + k + '"' + (i.status === k ? ' selected' : '') + '>' + STATUS_TEXT[k] + '</option>';
                }).join('') + '</select></label></article>';
        }).join('');
        body.querySelectorAll('select[data-id]').forEach(function (sel) {
            sel.onchange = function () {
                api('PATCH', '/api/shelter/interests/' + sel.dataset.id + asQ(), { status: sel.value })
                    .then(function () { toast('상태를 "' + STATUS_TEXT[sel.value] + '"(으)로 바꿨어요'); })
                    .catch(function (e) { toast(e.message); });
            };
        });
    });
}

function drawShelterCurious(body) {
    return api('GET', '/api/shelter/curious' + asQ()).then(function (list) {
        if (!list.length) { body.innerHTML = '<p class="q-desc">아직 요청이 없어요. 성격 정보가 없는 카드에서 사용자가 "성격 궁금해요"를 누르면 여기에 모여요.</p>'; return; }
        body.innerHTML = '<p class="q-desc">사용자들이 성격을 궁금해한 아이예요. 성격을 적어 주면 카드에 "보호소 작성"으로 가장 먼저 보여요.</p>' +
            '<ul class="places">' + list.map(function (c) {
                var a = c.animal || {};
                return '<li><b>' + esc(a.kindName || c.animalId) + '</b>' + (a.age === null || a.age === undefined ? '' : ' · ' + (a.age === 0 ? '1살 미만' : a.age + '살')) +
                    ' · <b class="count">' + c.count + '명</b>이 궁금해해요 <button type="button" class="link" data-note="' + esc(c.animalId) + '">성격 입력</button></li>';
            }).join('') + '</ul>';
        body.querySelectorAll('[data-note]').forEach(function (b) {
            b.onclick = function () { state.noteFocus = b.dataset.note; renderShelter('notes'); };
        });
    });
}

function drawShelterNotes(body) {
    var u = me();
    var key = state.viewAs || u.shelterKey;
    var readOnly = !!state.viewAs;
    var mine = state.pets.filter(function (p) { return shelterKeyOf(p) === key; });
    var tags = TRAIT_WORDS.map(function (t) { return t.tag; });
    if (state.noteFocus) mine.sort(function (a, b) { return (b.id === state.noteFocus) - (a.id === state.noteFocus); });
    if (!mine.length) {
        body.innerHTML = '<p class="q-desc">지금 불러온 공고(최근 ' + state.pets.length + '건)에 이 보호소 아이가 없어요.</p>';
        return Promise.resolve();
    }
    body.innerHTML = '<p class="q-desc">담당자가 아는 성격을 골라 주세요. 카드에 "보호소 작성"으로 공고 문구보다 먼저 보이고, 매칭 점수 계산에도 쓰여요.</p>' +
        mine.map(function (p) {
            var note = (state.notes || {})[p.id] || { tags: [], memo: '' };
            return '<article class="request note-edit" data-id="' + esc(p.id) + '">' +
                '<div class="request-head">' + (p.photo ? '<img src="' + esc(p.photo) + '" alt="" class="thumb">' : '<span class="thumb"></span>') +
                '<div><p class="request-animal">' + esc(p.kindName) + ' · ' + (p.age === null ? '' : (p.age === 0 ? '1살 미만' : p.age + '살')) + ' · ' + esc(p.sex) + '</p>' +
                '<p class="q-desc">공고 특징: ' + esc(p.specialMark || '없음') + '</p></div></div>' +
                '<div class="chips small">' + tags.map(function (t) {
                    return '<button type="button" class="chip' + (note.tags.indexOf(t) >= 0 ? ' on' : '') + '" data-tag="' + esc(t) + '">' + esc(t) + '</button>';
                }).join('') + '</div>' +
                '<label class="field">메모 (선택, 카드에 그대로 보여요)<input type="text" maxlength="300" class="note-memo" value="' + esc(note.memo || '') + '" placeholder="예: 산책할 때 줄을 잘 따라요"></label>' +
                (readOnly ? '' : '<button type="button" class="btn ghost" data-act="save">저장</button>') + '</article>';
        }).join('');
    state.noteFocus = null;
    body.querySelectorAll('.note-edit').forEach(function (card) {
        card.querySelector('.chips').onclick = function (e) { var c = e.target.closest('[data-tag]'); if (c) c.classList.toggle('on'); };
        if (readOnly) return;
        card.querySelector('[data-act=save]').onclick = function () {
            var pet = state.pets.find(function (p) { return p.id === card.dataset.id; });
            var picked = Array.prototype.map.call(card.querySelectorAll('.chip.on'), function (c) { return c.dataset.tag; });
            var memo = card.querySelector('.note-memo').value;
            api('PUT', '/api/shelter/notes/' + encodeURIComponent(pet.id), { shelterKey: shelterKeyOf(pet), tags: picked, memo: memo }).then(function () {
                state.notes = state.notes || {};
                if (u.verified !== 1) { toast('저장했어요. 보호소 확인이 끝나면 카드에 보여요'); return; }
                if (picked.length || memo.trim()) state.notes[pet.id] = { animalId: pet.id, tags: picked, memo: memo.trim(), shelterName: u.shelterName };
                else delete state.notes[pet.id];
                state.pets = state.pets.map(function (p) {
                    if (p.id !== pet.id) return p;
                    return state.notes[p.id] ? withNote(p, state.notes[p.id]) : withNote(p, { tags: [], memo: null });
                });
                toast('저장했어요. 카드에 바로 보여요');
            }).catch(function (e) { toast(e.message); });
        };
    });
    return Promise.resolve();
}

// ---------- 커뮤니티 ----------
function renderCommunity(kind) {
    setHere('community');
    app.innerHTML = '<section class="screen"><p class="part">커뮤니티</p><h1>입양 이야기</h1>' +
        '<p class="q-desc">입양을 고민하는 사람과 먼저 입양한 사람이 닉네임으로 이야기를 나눠요.</p>' +
        '<div class="first-box"><p class="fit-title">처음 입양한다면</p>' +
        '<p class="q-desc">입양 전에 확인할 것과 보호소에 물어보면 좋은 질문을 먼저 읽어 보세요.</p>' +
        '<button type="button" class="link" data-nav="guide">입양 가이드 보기 →</button></div>' +
        '<div class="tabs">' + ['all', 'review', 'question', 'free'].map(function (k) {
            return '<button type="button" class="tab' + (kind === k ? ' on' : '') + '" data-kind="' + k + '">' + (k === 'all' ? '전체' : KIND_TEXT[k]) + '</button>';
        }).join('') + '</div>' +
        '<p class="q-desc kind-desc">' + KIND_DESC[kind] + '</p>' +
        '<button type="button" class="btn" id="write">글쓰기</button>' +
        '<div id="posts"><p class="q-desc">불러오는 중…</p></div>' +
        '<details class="rules"><summary>커뮤니티에서 지켜 주세요</summary><ul>' +
        '<li>내 연락처나 다른 사람의 개인 정보는 적지 않아요. 입양 연락은 보호소를 통해 해요.</li>' +
        '<li>동물을 사고팔거나 개인 분양을 하는 글은 올리지 않아요.</li>' +
        '<li>보호소나 다른 사람에 대한 글은 겪은 사실 그대로 적어요.</li></ul></details></section>';
    app.querySelector('.tabs').onclick = function (e) { var t = e.target.closest('[data-kind]'); if (t) renderCommunity(t.dataset.kind); };
    document.getElementById('write').onclick = function () { requireLogin(null, function () { renderWrite(kind === 'all' ? 'review' : kind); }); };
    api('GET', '/api/posts' + (kind === 'all' ? '' : '?kind=' + kind)).then(function (list) {
        var box = document.getElementById('posts');
        if (!box) return;
        box.innerHTML = list.length ? list.map(function (p) {
            return '<button type="button" class="post-row" data-post="' + p.id + '"><span class="pill">' + KIND_TEXT[p.kind] + '</span>' +
                '<b>' + esc(p.title) + '</b><small>' + esc(p.preview) + '</small>' +
                '<small class="meta">' + esc(p.author) + ' · ' + dateText(p.createdAt) + (p.comments ? ' · 댓글 ' + p.comments : '') + '</small></button>';
        }).join('') : '<div class="empty"><p>' + KIND_EMPTY[kind] + '</p></div>';
        box.onclick = function (e) { var r = e.target.closest('[data-post]'); if (r) renderPost(+r.dataset.post); };
    }).catch(function (e) { document.getElementById('posts').innerHTML = '<p class="form-error">' + esc(e.message) + '</p>'; });
}

// 만족도 통계: 매칭 점수가 높을수록 만족도도 높은지 (배점 검증)
function drawStats(box) {
    api('GET', '/api/surveys/summary').then(function (s) {
        if (!box || !document.body.contains(box)) return;
        box.innerHTML = '<p class="fit-title">지금까지 모인 응답 ' + s.count + '개' + (s.count ? ' · 평균 만족도 ' + s.avg + ' / 5 · 입양함 ' + s.adopted + '명' : '') + '</p>' +
            (s.count ? '<table class="band-table">' + s.bands.map(function (b) {
                return '<tr><th>매칭 ' + b.band + '점</th><td>' + (b.n ? '평균 만족도 <b>' + b.avg + '</b> / 5' : '응답 없음') + '</td><td class="q-desc">' + b.n + '명</td></tr>';
            }).join('') + '</table>' +
                (s.offItems.length ? '<p class="q-desc">실제와 가장 달랐던 항목: ' + s.offItems.slice(0, 3).map(function (o) { return esc(o.item) + ' ' + o.n + '명'; }).join(', ') + '</p>' : '') :
                '<p class="q-desc">아직 응답이 없어요. 첫 응답을 남겨 주세요.</p>');
    }).catch(function () { box.innerHTML = ''; });
}

function renderWrite(kind) {
    state.subScreen = true;
    app.innerHTML = '<section class="screen"><p class="part">커뮤니티 · 글쓰기</p><h1>이야기 남기기</h1>' +
        '<div class="chips" id="w-kind">' + Object.keys(KIND_TEXT).map(function (k) {
            return '<button type="button" class="chip' + (k === kind ? ' on' : '') + '" data-kind="' + k + '">' + KIND_TEXT[k] + '</button>';
        }).join('') + '</div>' +
        '<label class="field">제목<input type="text" id="w-title" maxlength="80"></label>' +
        '<label class="field">내용<textarea id="w-body" rows="8" maxlength="3000" placeholder="' + KIND_HINT[kind] + '"></textarea></label>' +
        '<p class="q-desc">다른 사람의 연락처나 개인 정보는 적지 말아 주세요.</p>' +
        '<p class="form-error" id="w-error" role="alert"></p>' +
        '<div class="nav"><button type="button" class="btn ghost" id="w-cancel">취소</button><button type="button" class="btn" id="w-submit">올리기</button></div></section>';
    var picked = kind;
    document.getElementById('w-kind').onclick = function (e) {
        var c = e.target.closest('[data-kind]');
        if (!c) return;
        picked = c.dataset.kind;
        this.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
        document.getElementById('w-body').placeholder = KIND_HINT[picked];
    };
    document.getElementById('w-cancel').onclick = function () { renderCommunity('all'); };
    document.getElementById('w-submit').onclick = function () {
        var btn = this;
        btn.disabled = true;
        api('POST', '/api/posts', { kind: picked, title: document.getElementById('w-title').value, body: document.getElementById('w-body').value })
            .then(function (res) { toast('올렸어요'); renderPost(res.id); })
            .catch(function (e) { document.getElementById('w-error').textContent = e.message; btn.disabled = false; });
    };
}

function renderPost(id) {
    state.subScreen = true;
    app.innerHTML = '<section class="screen"><p class="q-desc">불러오는 중…</p></section>';
    api('GET', '/api/posts/' + id).then(function (p) {
        var u = me();
        app.innerHTML = '<section class="screen"><button type="button" class="link back" id="p-back">← 커뮤니티</button>' +
            '<p class="part">' + KIND_TEXT[p.kind] + '</p><h1>' + esc(p.title) + '</h1>' +
            '<p class="q-desc">' + esc(p.author) + (u && u.id === p.userId ? ' <span class="mine">내 글</span>' : '') + ' · ' + dateText(p.createdAt) + '</p>' +
            '<div class="post-body">' + esc(p.body) + '</div>' +
            (u && u.id === p.userId ? '<button type="button" class="link" id="p-del">글 지우기</button>' : '') +
            '<p class="fit-title">댓글 ' + p.comments.length + '</p>' +
            '<ul class="comments">' + p.comments.map(function (c) {
                return '<li><b>' + esc(c.author) + '</b> <small>' + dateText(c.createdAt) + '</small>' +
                    (u && u.id === c.userId ? ' <button type="button" class="link" data-del="' + c.id + '">지우기</button>' : '') +
                    '<p>' + esc(c.body) + '</p></li>';
            }).join('') + '</ul>' +
            (u ? '<label class="field">댓글<textarea id="c-body" rows="2" maxlength="1000"></textarea></label>' +
                '<button type="button" class="btn ghost" id="c-submit">댓글 달기</button>' :
                '<button type="button" class="btn ghost" id="c-login">로그인하고 댓글 달기</button>') + '</section>';
        document.getElementById('p-back').onclick = function () { renderCommunity('all'); };
        var del = document.getElementById('p-del');
        if (del) del.onclick = function () {
            if (!window.confirm('이 글을 지울까요? 댓글도 함께 지워지고 되돌릴 수 없어요.')) return;
            api('DELETE', '/api/posts/' + id).then(function () { toast('글을 지웠어요'); renderCommunity('all'); }).catch(function (e) { toast(e.message); });
        };
        app.querySelectorAll('[data-del]').forEach(function (b) {
            b.onclick = function () { if (!window.confirm('이 댓글을 지울까요?')) return; api('DELETE', '/api/comments/' + b.dataset.del).then(function () { renderPost(id); }).catch(function (e) { toast(e.message); }); };
        });
        if (u) document.getElementById('c-submit').onclick = function () {
            api('POST', '/api/posts/' + id + '/comments', { body: document.getElementById('c-body').value })
                .then(function () { renderPost(id); }).catch(function (e) { toast(e.message); });
        };
        else document.getElementById('c-login').onclick = function () { renderAuth('login', function () { renderPost(id); }, null, 'community'); };
    }).catch(function (e) { app.innerHTML = '<section class="screen"><p class="form-error">' + esc(e.message) + '</p></section>'; });
}

// ---------- 매칭 만족도 설문조사 (따로 된 화면) ----------
// 좋아요한 아이를 만난 뒤 만족도를 남기고, 모인 응답으로 매칭 점수 배점이 맞는지 본다
function feedbackRows() {
    return rankPets(Object.assign({}, state.profile, { maxKm: 100000, keepUnknown: true, wantSpecies: '상관없음' }), state.pets)
        .filter(function (r) { return state.likes.indexOf(r.pet.id) >= 0; });
}
function renderFeedback() {
    setHere('feedback');
    var u = me();
    var adopter = u && u.role === 'adopter';
    var rows = adopter ? feedbackRows() : [];
    app.innerHTML = '<section class="screen"><p class="part">매칭 만족도 설문</p><h1>만나 보니 어땠나요?</h1>' +
        '<p class="q-desc">매칭 점수의 배점(활동량 30 · 다른 동물 25 · 외출 시간 20 · 키운 경험 15 · 집 형태 5 · 크기 5)은 입양 반환 이유 통계로 정했어요. 이 배점이 실제로 맞는지는 아이를 만나 본 사람만 알려 줄 수 있어요. 이름이나 연락처 없이 매칭 점수와 만족도만 모아요.</p>' +
        '<h2>내가 답할 아이</h2>' +
        (!u ? '<p class="q-desc">로그인하면 좋아요한 아이마다 만족도를 남길 수 있어요.</p><button type="button" class="btn ghost" data-nav="login">로그인</button>' :
            !adopter ? '<p class="q-desc">설문은 입양 희망자 계정으로 남길 수 있어요. 아래 결과는 누구나 볼 수 있어요.</p>' :
            rows.length ? rows.map(function (r) {
                return '<div class="match-item"><h2>' + esc(r.pet.kindName) + ' · ' + (r.pet.age === null ? '' : (r.pet.age === 0 ? '1살 미만' : r.pet.age + '살') + ' · ') + esc(r.pet.careNm) + '</h2>' +
                    '<p class="q-desc">매칭 점수 ' + r.match.score + '점</p>' + surveyBoxHtml(r) + '</div>';
            }).join('') :
            '<p class="q-desc">아직 좋아요한 아이가 없어요. 소개팅 카드에서 좋아요를 누르고, 보호소와 연락하거나 만나 본 뒤 여기서 남겨 주세요.</p><button type="button" class="btn ghost" data-nav="deck">소개팅 카드로</button>') +
        '<h2>모인 결과</h2>' +
        '<p class="q-desc">매칭 점수가 높을수록 만족도도 높으면 배점이 잘 맞는다는 뜻이에요. "실제와 가장 달랐던 항목"이 많이 나온 항목은 배점을 다시 살펴봐요.</p>' +
        '<div class="stats" id="stats"></div></section>';
    drawStats(document.getElementById('stats'));
    if (rows.length) loadMine().then(function () { fillSurveyBoxes(rows); });
}
// 내 매칭에는 설문 대신 바로가기만 둔다 (남겼으면 남긴 만족도를 함께)
function feedbackLinkHtml(r) { return '<div class="fb-link" data-id="' + esc(r.pet.id) + '"></div>'; }
function fillFeedbackLinks() {
    document.querySelectorAll('.fb-link').forEach(function (box) {
        var done = state.mySurveys && state.mySurveys[box.dataset.id];
        box.innerHTML = '<p class="fit-title">만난 뒤 어땠나요?</p>' + (done ?
            '<p>남긴 만족도 <b>' + '★'.repeat(done.satisfaction) + '☆'.repeat(5 - done.satisfaction) + '</b> · ' + STAGE_TEXT[done.stage] + '</p>' : '') +
            '<button type="button" class="' + (done ? 'link' : 'btn ghost') + '" data-nav="feedback">' + (done ? '매칭 만족도 설문에서 고치기' : '매칭 만족도 설문 남기기') + '</button>';
    });
}

// ---------- 만족도 상자 (매칭 만족도 설문 화면 안) ----------
function surveyBoxHtml(r) { return '<div class="survey-box" data-id="' + esc(r.pet.id) + '"></div>'; }
function fillSurveyBoxes(rows) {
    document.querySelectorAll('.survey-box').forEach(function (box) {
        var r = rows.find(function (x) { return x.pet.id === box.dataset.id; });
        if (r) drawSurvey(box, r);
    });
}
function drawSurvey(box, r) {
    var u = me();
    if (u && u.role === 'shelter') { box.innerHTML = ''; return; }
    var done = state.mySurveys && state.mySurveys[r.pet.id];
    box.innerHTML = '<p class="fit-title">만난 뒤 어땠나요?</p>' + (done ?
        '<p>남긴 만족도 <b>' + '★'.repeat(done.satisfaction) + '☆'.repeat(5 - done.satisfaction) + '</b> · ' + STAGE_TEXT[done.stage] +
        (done.offItem ? ' · 가장 달랐던 항목: ' + esc(done.offItem) : '') + '</p><button type="button" class="link" data-act="edit">고치기</button>' :
        '<p class="q-desc">만족도를 남기면 매칭 점수가 실제로 잘 맞는지 확인하는 데 쓰여요. 개인 정보 없이 점수와 만족도만 모아서 보여 줘요.</p>' +
        '<button type="button" class="btn ghost" data-act="edit">만족도 남기기</button>');
    box.querySelector('[data-act=edit]').onclick = function () {
        requireLogin('adopter', function () {
            loadMine().then(function () {
                if (!document.body.contains(box)) { renderMatches(); return; }
                drawSurveyForm(box, r, state.mySurveys && state.mySurveys[r.pet.id]);
            });
        });
    };
}
function drawSurveyForm(box, r, prev) {
    var pick = { stage: prev ? prev.stage : null, sat: prev ? prev.satisfaction : null, off: prev ? prev.offItem : null };
    var items = r.match.parts.map(function (p) { return p.label; });
    box.innerHTML = '<p class="fit-title">만난 뒤 어땠나요?</p>' +
        '<p class="q-label">어디까지 했나요?</p><div class="chips small" data-pick="stage">' + Object.keys(STAGE_TEXT).map(function (k) {
            return '<button type="button" class="chip' + (pick.stage === k ? ' on' : '') + '" data-v="' + k + '">' + STAGE_TEXT[k] + '</button>';
        }).join('') + '</div>' +
        '<p class="q-label">이 아이와 얼마나 잘 맞았나요?</p><div class="chips small" data-pick="sat">' + [1, 2, 3, 4, 5].map(function (n) {
            return '<button type="button" class="chip' + (pick.sat === n ? ' on' : '') + '" data-v="' + n + '">' + n + (n === 1 ? ' 전혀' : n === 5 ? ' 아주 잘' : '') + '</button>';
        }).join('') + '</div>' +
        '<p class="q-label">매칭 점수 항목 중 실제와 가장 달랐던 것</p><div class="chips small" data-pick="off">' + items.concat(['없음']).map(function (it) {
            return '<button type="button" class="chip' + ((pick.off || '없음') === it && (prev || it !== '없음') ? ' on' : '') + '" data-v="' + esc(it) + '">' + esc(it) + '</button>';
        }).join('') + '</div>' +
        '<label class="field">한마디 (선택)<textarea class="s-comment" rows="2" maxlength="500">' + esc(prev && prev.comment || '') + '</textarea></label>' +
        '<p class="form-error" role="alert"></p>' +
        '<div class="row-btns"><button type="button" class="btn" data-act="send">저장</button><button type="button" class="btn ghost" data-act="back">취소</button></div>';
    box.querySelectorAll('[data-pick]').forEach(function (group) {
        group.onclick = function (e) {
            var c = e.target.closest('[data-v]');
            if (!c) return;
            group.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === c); });
            var k = group.dataset.pick;
            pick[k] = k === 'sat' ? +c.dataset.v : c.dataset.v;
        };
    });
    box.querySelector('[data-act=back]').onclick = function () { drawSurvey(box, r); };
    box.querySelector('[data-act=send]').onclick = function () {
        var err = box.querySelector('.form-error');
        if (!pick.stage || !pick.sat) { err.textContent = '진행 단계와 만족도를 골라 주세요'; return; }
        api('POST', '/api/surveys', {
            animalId: r.pet.id, stage: pick.stage, satisfaction: pick.sat, matchScore: r.match.score,
            parts: r.match.parts.map(function (p) { return { label: p.label, got: p.got, max: p.max }; }),
            offItem: pick.off && pick.off !== '없음' ? pick.off : null, comment: box.querySelector('.s-comment').value
        }).then(function () { return loadMine(); }).then(function () {
            toast('고마워요. 매칭 점수 검증에 쓸게요');
            if (pick.stage === 'adopted' && !planOf(r.pet.id)) startPlan(r.pet.id, false);
            renderFeedback();
            renderSide();
        }).catch(function (e) { err.textContent = e.message; });
    };
}

// ---------- 첫 30일 플랜 (입양한 날부터 날짜별 할 일, 이 브라우저에 저장) ----------
// 아이마다 다르므로 우리 일정이 정답은 아니다: 보호소가 알려 준 방법을 먼저 따르도록 안내한다
var PLAN_NOTE = '<p class="plan-note">아이마다 성격과 건강이 달라서 이 일정이 정답은 아니에요. 데려올 때 보호소에 이 아이에게 맞는 방법을 한 번 물어보고, 보호소가 알려 준 방법이 있으면 그 방법대로 하세요.</p>';
var PLAN = [
    [0, '첫날', '조용한 곳에 잠자리·물·화장실을 마련하고, 보호소에서 먹던 사료를 그대로 줘요'],
    [1, '1~3일', '억지로 안거나 만지지 말고, 스스로 다가올 때까지 기다려요'],
    [3, '3일', '밥·산책·잠자는 시간을 매일 같은 시간으로 맞춰요'],
    [7, '7일', '가까운 동물병원에서 첫 건강검진을 받아요 (아래 "입양 후 가까운 곳" 참고)'],
    [14, '14일', '산책·놀이 시간을 조금씩 늘리고, 이름 부르기·앉아 같은 기본 훈련을 시작해요'],
    [21, '21일', '혼자 있는 시간을 짧게부터 연습해요 (분리불안 예방)'],
    [30, '30일', '동물등록: 2개월령 이상 개는 데려온 날부터 30일 안에 해야 해요 (고양이는 선택)'],
    [30, '30일', '한 달 후기: 메뉴의 "매칭 만족도 설문"에 만족도를 다시 남겨 주세요'],
    [180, '6개월 안', '입양비 지원 신청 (지역마다 조건이 달라요)']
];
function planOf(id) { return (load('plan') || {})[id] || null; }
function savePlan(id, plan) { var all = load('plan') || {}; if (plan) all[id] = plan; else delete all[id]; save('plan', all); }
function startPlan(id, rerender) {
    var d = new Date();
    savePlan(id, { adoptedAt: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), done: [] });
    if (rerender) rerenderPlanScreen();
}
function planBoxHtml(r) {
    var plan = planOf(r.pet.id);
    if (!plan) {
        return '<div class="plan-box"><p class="fit-title">첫 30일 플랜</p><p class="q-desc">입양했다면 오늘부터 날짜별로 할 일을 알려 드려요.</p>' +
            '<button type="button" class="btn ghost" data-plan-start="' + esc(r.pet.id) + '">입양했어요 · 플랜 시작</button></div>';
    }
    var start = new Date(plan.adoptedAt + 'T00:00:00');
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var day = Math.round((today - start) / 864e5);
    return '<div class="plan-box"><p class="fit-title">첫 30일 플랜 · 입양 ' + (day >= 0 ? 'D+' + day : '') + '</p>' +
        '<p class="q-desc">' + plan.adoptedAt.replace(/-/g, '.') + ' 입양 · 보호소가 알려 준 방법이 있으면 그 방법이 먼저예요</p><ul class="plan-list">' + PLAN.map(function (p, i) {
            var due = new Date(start.getTime() + p[0] * 864e5);
            var done = plan.done.indexOf(i) >= 0;
            var cls = done ? 'done' : (day > p[0] ? 'late' : (day >= p[0] - 1 ? 'now' : ''));
            return '<li class="' + cls + '"><label><input type="checkbox" data-plan="' + esc(r.pet.id) + '" data-i="' + i + '"' + (done ? ' checked' : '') + '>' +
                '<b>' + p[1] + '</b> <small>' + (due.getMonth() + 1) + '/' + due.getDate() + '</small> ' + esc(p[2]) + '</label></li>';
        }).join('') + '</ul><button type="button" class="link" data-plan-stop="' + esc(r.pet.id) + '">플랜 지우기</button></div>';
}
document.addEventListener('click', function (e) {
    var s = e.target.closest('[data-plan-start]');
    if (s) { startPlan(s.dataset.planStart, true); return; }
    var x = e.target.closest('[data-plan-stop]');
    if (x) { savePlan(x.dataset.planStop, null); rerenderPlanScreen(); }
});
document.addEventListener('change', function (e) {
    var c = e.target.closest('[data-plan]');
    if (!c) return;
    var plan = planOf(c.dataset.plan);
    var i = +c.dataset.i;
    plan.done = plan.done.filter(function (x) { return x !== i; });
    if (c.checked) plan.done.push(i);
    savePlan(c.dataset.plan, plan);
    c.closest('li').className = c.checked ? 'done' : '';
});

renderTopNav();
// 로그인 상태가 아직 유효한지 확인 (다른 기기에서 로그아웃했거나 만료됐으면 풀린다)
if (auth) api('GET', '/api/me').then(function (r) { auth.user = r.user; save('auth', auth); renderTopNav(); }).catch(function () { /* 401이면 api()가 풀어 준다 */ });
