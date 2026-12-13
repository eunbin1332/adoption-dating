// API 검사: 로컬 서버(npx wrangler dev -c worker/wrangler.api.toml --local)에 대고 돌린다
//   npx wrangler dev -c worker/wrangler.api.toml --local --port 8788
//   API_URL=http://127.0.0.1:8788 node test/api.test.js
// 실제 배포 서버에 돌리면 검사용 계정과 글이 남으니 로컬에서만 쓴다.
// 관리자 검사: 로컬 DB에서 admin-test@test.kr 계정에 is_admin = 1 을 켜 둔다 (가입만으로는 관리자가 될 수 없다)
// 횟수 제한 때문에 여러 번 돌릴 때는 먼저 로컬 DB에서 DELETE FROM rate_limits 를 실행한다
var assert = require('assert');
var BASE = process.env.API_URL || 'http://127.0.0.1:8787';
var ORIGIN = 'http://127.0.0.1:5500';
var stamp = Date.now();

var nickSeq = 0, ipSeq = 0;
function call(method, path, body, token) {
    // 가입할 때 닉네임을 안 적은 검사는 겹치지 않는 닉네임을 붙인다
    if (path === '/api/signup' && body && body.nickname === undefined) body = Object.assign({ nickname: 'n' + (stamp % 1e6) + '_' + (++nickSeq) }, body);
    var headers = { 'Origin': ORIGIN, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    // 로컬 서버에서만: 요청마다 다른 IP로 보여 IP 횟수 제한에 걸리지 않게 한다 (실제 서버에서는 Cloudflare가 이 값을 덮어쓴다)
    headers['CF-Connecting-IP'] = '10.' + (stamp % 250) + '.' + (++ipSeq % 250) + '.1';
    return fetch(BASE + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
        .then(function (res) { return res.json().then(function (data) { return { status: res.status, data: data }; }); });
}

(async function () {
    // 다른 사이트에서 온 요청은 막는다
    var bad = await fetch(BASE + '/api/posts', { headers: { Origin: 'https://evil.example' } });
    assert.strictEqual(bad.status, 403);

    // 회원가입: 입양 희망자, 보호소
    var a = await call('POST', '/api/signup', { email: 'adopter' + stamp + '@test.kr', password: 'pass1234', name: '권입양', phone: '010-0000-0000', role: 'adopter' });
    assert.strictEqual(a.status, 200, JSON.stringify(a.data));
    var adopter = a.data.token;
    assert.strictEqual(a.data.user.role, 'adopter');
    var s = await call('POST', '/api/signup', { email: 'shelter' + stamp + '@test.kr', password: 'pass1234', name: '김담당', role: 'shelter', shelterKey: 'SHELTER-' + stamp, shelterName: '검사 보호소' });
    assert.strictEqual(s.status, 200, JSON.stringify(s.data));
    var shelter = s.data.token;
    assert.strictEqual(s.data.user.verified, 0, '보호소는 가입하면 확인 대기');
    var shelterId = s.data.user.id;
    // 관리자 (users.is_admin)
    var ad = await call('POST', '/api/signup', { email: 'admin-test@test.kr', password: 'pass1234', name: '관리자' });
    if (ad.status === 409) ad = await call('POST', '/api/login', { email: 'admin-test@test.kr', password: 'pass1234' });
    var admin = ad.data.token;
    assert.strictEqual(ad.data.user.admin, true, 'is_admin 표시가 켜진 계정만 관리자');
    assert.strictEqual(a.data.user.admin, false);

    // 같은 이메일, 짧은 비밀번호, 틀린 비밀번호
    assert.strictEqual((await call('POST', '/api/signup', { email: 'adopter' + stamp + '@test.kr', password: 'pass1234', name: 'x' })).status, 409);
    assert.strictEqual((await call('POST', '/api/signup', { email: 'x' + stamp + '@test.kr', password: 'short', name: 'x' })).status, 400);
    assert.strictEqual((await call('POST', '/api/login', { email: 'adopter' + stamp + '@test.kr', password: 'wrongpass' })).status, 401);
    var relog = await call('POST', '/api/login', { email: 'ADOPTER' + stamp + '@test.kr', password: 'pass1234' });
    assert.strictEqual(relog.status, 200, '이메일 대소문자는 구분하지 않는다');
    assert.strictEqual((await call('GET', '/api/me', null, adopter)).data.user.name, '권입양');
    assert.strictEqual((await call('GET', '/api/me')).status, 401);

    // 입양 관심: 입양 희망자만 보낼 수 있고, 보호소는 자기 보호소 것만 본다
    var interest = { animalId: 'A' + stamp, shelterKey: 'SHELTER-' + stamp, animal: { kindName: '말티즈', age: 3 }, summary: { matchScore: 86 }, message: '주말에 방문하고 싶어요', shareContact: true };
    assert.strictEqual((await call('POST', '/api/interests', interest, shelter)).status, 403, '보호소는 입양 관심을 못 보낸다');
    assert.strictEqual((await call('POST', '/api/interests', interest, adopter)).status, 200);

    // 확인 전 보호소: 건수만 보이고 이름·연락처는 안 보인다, 상태도 못 바꾼다
    var pending = (await call('GET', '/api/shelter/interests', null, shelter)).data;
    assert.strictEqual(pending.verified, 0);
    assert.strictEqual(pending.count, 1);
    assert.deepStrictEqual(pending.items, []);
    // 관리자만 승인할 수 있고, 어떻게 확인했는지 적어야 한다
    assert.strictEqual((await call('POST', '/api/admin/shelters/' + shelterId, { action: 'approve', note: '통화' }, shelter)).status, 403);
    assert.strictEqual((await call('POST', '/api/admin/shelters/' + shelterId, { action: 'approve' }, admin)).status, 400);
    var waiting = (await call('GET', '/api/admin/shelters', null, admin)).data;
    assert.ok(waiting.some(function (x) { return x.id === shelterId && x.verified === 0; }));
    assert.strictEqual((await call('POST', '/api/admin/shelters/' + shelterId, { action: 'approve', note: '대표번호 051-000-0000 통화, 김담당 재직 확인' }, admin)).status, 200);
    assert.strictEqual((await call('GET', '/api/me', null, shelter)).data.user.verified, 1);

    var list = (await call('GET', '/api/shelter/interests', null, shelter)).data.items;
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].adopter.phone, '010-0000-0000', '동의하면 연락처가 보인다');
    assert.strictEqual(list[0].summary.matchScore, 86);
    // 연락처 공유를 끄면 보호소에 이름만 보인다
    await call('POST', '/api/interests', Object.assign({}, interest, { shareContact: false }), adopter);
    list = (await call('GET', '/api/shelter/interests', null, shelter)).data.items;
    assert.strictEqual(list.length, 1, '같은 아이에 다시 보내면 하나로 합쳐진다');
    assert.strictEqual(list[0].adopter.phone, undefined);
    assert.strictEqual(list[0].adopter.email, undefined);
    // 상태 바꾸기
    assert.strictEqual((await call('PATCH', '/api/shelter/interests/' + list[0].id, { status: 'contacted' }, shelter)).status, 200);
    assert.strictEqual((await call('GET', '/api/interests/mine', null, adopter)).data[0].status, 'contacted');
    assert.strictEqual((await call('PATCH', '/api/shelter/interests/' + list[0].id, { status: 'hacked' }, shelter)).status, 400);

    // 다른 보호소는 이 신청을 못 본다
    var other = (await call('POST', '/api/signup', { email: 'other' + stamp + '@test.kr', password: 'pass1234', name: '이다른', role: 'shelter', shelterKey: 'OTHER-' + stamp, shelterName: '다른 보호소' })).data.token;
    assert.strictEqual((await call('GET', '/api/shelter/interests', null, other)).data.count, 0);
    assert.strictEqual((await call('PATCH', '/api/shelter/interests/' + list[0].id, { status: 'closed' }, other)).status, 403, '확인 전이라 못 바꾼다');

    // 관리자는 ?as= 로 보호소 화면을 읽기 전용으로 본다
    var asView = (await call('GET', '/api/shelter/interests?as=' + encodeURIComponent('SHELTER-' + stamp), null, admin)).data;
    assert.strictEqual(asView.items.length, 1);
    assert.strictEqual(asView.viewOnly, true);
    assert.strictEqual((await call('PATCH', '/api/shelter/interests/' + list[0].id + '?as=' + encodeURIComponent('SHELTER-' + stamp), { status: 'closed' }, admin)).status, 403);
    assert.strictEqual((await call('GET', '/api/shelter/interests?as=x', null, adopter)).status, 403, '관리자가 아니면 as를 못 쓴다');

    // 성격 궁금해요: 같은 사람이 여러 번 눌러도 한 번
    var cur = { animalId: 'C' + stamp, shelterKey: 'SHELTER-' + stamp, clientId: 'client-aaaa', animal: { kindName: '믹스견' } };
    await call('POST', '/api/curious', cur);
    await call('POST', '/api/curious', cur);
    await call('POST', '/api/curious', Object.assign({}, cur, { clientId: 'client-bbbb' }));
    var curious = (await call('GET', '/api/shelter/curious', null, shelter)).data;
    assert.strictEqual(curious[0].count, 2);

    // 보호소 성격 메모: 우리 보호소 공고에만
    assert.strictEqual((await call('PUT', '/api/shelter/notes/C' + stamp, { shelterKey: 'SHELTER-' + stamp, tags: ['차분함', '사람 좋아함'], memo: '산책할 때 줄을 잘 따라요' }, shelter)).status, 200);
    assert.strictEqual((await call('PUT', '/api/shelter/notes/C' + stamp, { shelterKey: 'SHELTER-' + stamp, tags: ['활발함'] }, other)).status, 403);
    assert.strictEqual((await call('PUT', '/api/shelter/notes/D' + stamp, { shelterKey: 'OTHER-' + stamp, tags: ['활발함'] }, other)).status, 200, '확인 전에도 적어 둘 수는 있다');
    assert.strictEqual((await call('GET', '/api/notes?ids=D' + stamp)).data.length, 0, '확인 전 보호소 메모는 카드에 안 보인다');
    var notes = (await call('GET', '/api/notes?ids=C' + stamp + ',none')).data;
    assert.deepStrictEqual(notes[0].tags, ['차분함', '사람 좋아함']);
    assert.strictEqual(notes[0].shelterName, '검사 보호소');

    // 커뮤니티
    var post = await call('POST', '/api/posts', { kind: 'review', title: '입양 2주 차 후기', body: '처음엔 숨기만 했는데 이제 산책을 좋아해요' }, adopter);
    assert.strictEqual(post.status, 200);
    assert.strictEqual((await call('POST', '/api/posts', { kind: 'review', title: '익명', body: '로그인 없이' })).status, 401);
    await call('POST', '/api/posts/' + post.data.id + '/comments', { body: '축하드려요!' }, shelter);
    var detail = (await call('GET', '/api/posts/' + post.data.id)).data;
    assert.strictEqual(detail.comments.length, 1);
    assert.ok(detail.comments[0].author.indexOf('검사 보호소 · n') === 0, '보호소 댓글은 보호소 이름 + 닉네임');
    assert.ok(detail.author.indexOf('권입양') < 0, '커뮤니티에는 실명이 안 보인다');
    assert.ok((await call('GET', '/api/posts?kind=review')).data.some(function (p) { return p.id === post.data.id; }));
    assert.strictEqual((await call('DELETE', '/api/posts/' + post.data.id, null, shelter)).status, 403, '남의 글은 못 지운다');
    assert.strictEqual((await call('DELETE', '/api/posts/' + post.data.id, null, adopter)).status, 200);
    assert.strictEqual((await call('GET', '/api/posts/' + post.data.id)).status, 404);

    // 만족도와 요약
    assert.strictEqual((await call('POST', '/api/surveys', { animalId: 'A' + stamp, stage: 'visited', satisfaction: 4, matchScore: 86, offItem: '활동량' }, adopter)).status, 200);
    assert.strictEqual((await call('POST', '/api/surveys', { animalId: 'A' + stamp, stage: 'visited', satisfaction: 9 }, adopter)).status, 400);
    var sum = (await call('GET', '/api/surveys/summary')).data;
    assert.ok(sum.count >= 1);
    assert.ok(sum.bands[0].n >= 1, '80~100 구간에 들어간다');

    // 마이페이지: 연락처 바꾸기
    var upd = await call('PATCH', '/api/me', { phone: '010-9999-8888' }, adopter);
    assert.strictEqual(upd.data.user.phone, '010-9999-8888');
    assert.strictEqual(upd.data.user.name, '권입양', '안 보낸 값은 그대로');

    // 회원탈퇴: 비밀번호가 틀리면 안 되고, 맞으면 계정과 남긴 것이 모두 지워진다
    var bye = (await call('POST', '/api/signup', { email: 'bye' + stamp + '@test.kr', password: 'pass1234', name: '탈퇴자' })).data.token;
    var byePost = (await call('POST', '/api/posts', { kind: 'free', title: '곧 탈퇴', body: '안녕' }, bye)).data.id;
    assert.strictEqual((await call('DELETE', '/api/me', { password: 'wrong-pass' }, bye)).status, 400, '틀린 비밀번호는 400 (401이면 화면이 로그아웃시킴)');
    assert.strictEqual((await call('GET', '/api/me', null, bye)).status, 200, '틀려도 로그인은 그대로');
    assert.strictEqual((await call('DELETE', '/api/me', { password: 'pass1234' }, bye)).status, 200);
    assert.strictEqual((await call('POST', '/api/login', { email: 'bye' + stamp + '@test.kr', password: 'pass1234' })).status, 401);
    assert.strictEqual((await call('GET', '/api/posts/' + byePost)).status, 404, '탈퇴하면 쓴 글도 지워진다');

    // 닉네임: 같은 닉네임(대소문자 무시)은 못 쓰고, 규칙에 맞아야 한다
    var nk = 'Nick' + (stamp % 1e5);
    assert.strictEqual((await call('POST', '/api/signup', { email: 'nk1' + stamp + '@test.kr', password: 'pass1234', name: '가', nickname: nk })).status, 200);
    assert.strictEqual((await call('POST', '/api/signup', { email: 'nk2' + stamp + '@test.kr', password: 'pass1234', name: '나', nickname: nk.toLowerCase() })).status, 409);
    assert.strictEqual((await call('POST', '/api/signup', { email: 'nk3' + stamp + '@test.kr', password: 'pass1234', name: '다', nickname: '나 쁜!' })).status, 400);
    assert.strictEqual((await call('PATCH', '/api/me', { nickname: nk }, shelter)).status, 409, '남의 닉네임으로 못 바꾼다');

    // 로그아웃하면 토큰이 더는 통하지 않는다
    await call('POST', '/api/logout', null, adopter);
    assert.strictEqual((await call('GET', '/api/me', null, adopter)).status, 401);

    // 비밀번호 대입 막기: 5번 틀리면 맞는 비밀번호도 잠시 막힌다
    var lockEmail = 'lock' + stamp + '@test.kr';
    assert.strictEqual((await call('POST', '/api/signup', { email: lockEmail, password: 'pass1234', name: 'x' })).status, 200);
    for (var w = 0; w < 5; w++) assert.strictEqual((await call('POST', '/api/login', { email: lockEmail, password: 'wrong' + w + 'xxxx' })).status, 401);
    assert.strictEqual((await call('POST', '/api/login', { email: lockEmail, password: 'pass1234' })).status, 429, '5번 틀리면 잠금');

    console.log('API 검사 모두 통과');
})().catch(function (e) { console.error(e); process.exit(1); });
