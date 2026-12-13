// 매칭 계산 검사: node test/match.test.js
var assert = require('assert');
var fs = require('fs');
var vm = require('vm');
var m = require('../js/match.js');

// 샘플 데이터는 브라우저용 스크립트라 vm으로 읽는다
var ctx = {};
vm.runInNewContext(fs.readFileSync(__dirname + '/../data/sample-animals.js', 'utf8') + ';this.SAMPLE_ANIMALS = SAMPLE_ANIMALS;', ctx);
var today = new Date(2026, 10, 29);
var pets = ctx.SAMPLE_ANIMALS.map(function (a) { return m.normalizeAnimal(a, today); });
var byId = {};
pets.forEach(function (p) { byId[p.id] = p; });

// 실제 v2 응답 모양 (kindCd는 숫자 코드, 품종 글자는 kindFullNm)
var real = m.normalizeAnimal({ desertionNo: 'R1', kindFullNm: '[고양이] 코리안숏헤어', upKindNm: '고양이', kindCd: '000200', kindNm: '코리안숏헤어', age: '2026(60일미만)(년생)', weight: '0.16(Kg)', sexCd: 'M', neuterYn: 'N', specialMark: '신생자견', careLat: 35.1, careLng: 129.0 }, today);
assert.strictEqual(real.species, '고양이');
assert.strictEqual(real.kindName, '코리안숏헤어');
assert.strictEqual(real.age, 0);
assert.strictEqual(real.lat, 35.1);

// 공고 변환
assert.strictEqual(byId.S001.species, '개');
assert.strictEqual(byId.S001.size, '소형');
assert.strictEqual(byId.S001.age, 3);
assert.strictEqual(byId.S003.species, '고양이');
assert.strictEqual(byId.S005.age, 0);
assert.strictEqual(byId.S005.energySource, '나이로 추정');
assert.strictEqual(byId.S006.size, '대형');
assert.strictEqual(byId.S004.healthText, '피부병 치료 중', '건강 문장은 원문 그대로');
assert.strictEqual(byId.S012.energy, null, '특징 문구가 없으면 활동량을 지어내지 않는다');
assert.strictEqual(byId.S002.traits[0].source, '보호소 작성', '보호소 작성 태그가 먼저');
assert.strictEqual(m.daysLeft('20261202', today), 3);

var user = { house: '원룸', awayHours: 9, walk: 0, firstTime: true, otherPet: '없음', wantSpecies: '상관없음', wantSize: '상관없음', wantTags: [], maxKm: 20, loc: { lat: 35.1335, lng: 129.1033 } };

// 원룸 + 대형견은 확인할 점이 나온다
var big = m.matchPet(user, byId.S006);
assert.ok(big.check.some(function (c) { return c.indexOf('큰 편') >= 0; }));
// 외출 9시간 + 어린 아이는 시간 점수 0
assert.ok(m.matchPet(user, byId.S005).check.some(function (c) { return c.indexOf('어린 아이') >= 0; }));
// 활동량 모르면 중간 점수와 함께 "보호소에 물어보기"
assert.ok(m.matchPet(user, byId.S012).check.indexOf('활동량 정보 없음 · 보호소에 물어보기') >= 0);

// 매칭 점수 내역: 항목 점수의 합이 총점, 만점의 합이 100. 원룸·외출 9시간·산책 적음 + 활발한 대형견 예시
var bigParts = {};
big.parts.forEach(function (p) { bigParts[p.label] = p.got; });
assert.strictEqual(big.parts.reduce(function (s, p) { return s + p.got; }, 0), big.score);
assert.strictEqual(big.parts.reduce(function (s, p) { return s + p.max; }, 0), 100);
assert.deepStrictEqual(Object.keys(bigParts), ['활동량', '집 형태', '외출 시간', '키운 경험', '다른 동물', '원하는 상대']);
assert.strictEqual(bigParts['집 형태'], 0, '원룸 + 대형견은 집 점수 0');
// 배점은 반환 이유 비율(Powell 2021)을 따른다: 활동량 30, 다른 동물 25, 외출 20, 경험 15, 집 5, 선호 5
var maxes = {};
big.parts.forEach(function (p) { maxes[p.label] = p.max; });
assert.deepStrictEqual(maxes, { '활동량': 30, '집 형태': 5, '외출 시간': 20, '키운 경험': 15, '다른 동물': 25, '원하는 상대': 5 });
// 개를 키우는 사람에게 "다른 개와 잘 지냄"이 확인된 아이는 모르는 아이보다 15점 높다
var dogOwner = Object.assign({}, user, { otherPet: '개' });
var friendly = m.normalizeAnimal({ desertionNo: 'R6', kindFullNm: '[개] 믹스견', age: '2022(년생)', weight: '8(Kg)', specialMark: '다른 개와 잘 지냄' }, today);
var unknown = m.normalizeAnimal({ desertionNo: 'R7', kindFullNm: '[개] 믹스견', age: '2022(년생)', weight: '8(Kg)', specialMark: '' }, today);
var otherOf = function (r) { return r.parts.find(function (p) { return p.label === '다른 동물'; }).got; };
assert.strictEqual(otherOf(m.matchPet(dogOwner, friendly)) - otherOf(m.matchPet(dogOwner, unknown)), 15);
pets.forEach(function (p) {
    var mm = m.matchPet(user, p);
    assert.strictEqual(mm.parts.reduce(function (s, x) { return s + x.got; }, 0), mm.score, p.id + ' 항목 합 = 총점');
});

// 거리: 울산 보호소(D)는 20km 밖이라 빠진다
var ranked = m.rankPets(user, pets);
assert.ok(!ranked.some(function (r) { return r.pet.id === 'S009'; }));
assert.ok(ranked.every(function (r) { return r.km <= 20; }));
// 원룸·외출 김·산책 적음 사용자에게는 차분한 소형견이 대형 활발견보다 앞선다
var pos = function (id) { return ranked.findIndex(function (r) { return r.pet.id === id; }); };
assert.ok(pos('S011') < pos('S006'));
// 종류 거르기
assert.ok(m.rankPets(Object.assign({}, user, { wantSpecies: '고양이' }), pets).every(function (r) { return r.pet.species === '고양이'; }));

// 비용 안내
assert.ok(m.costNotes(byId.S002).some(function (n) { return n.indexOf('중성화') >= 0; }));
assert.ok(m.costNotes(byId.S004).some(function (n) { return n.indexOf('피부병 치료 중') >= 0; }));
assert.ok(m.matchPet(user, byId.S004).check.indexOf('건강: 피부병 치료 중 (공고 원문)') >= 0);

// 크기는 여러 개 고를 수 있다
assert.ok(m.matchPet(Object.assign({}, user, { wantSize: ['소형', '중형'] }), byId.S001).good.indexOf('원하는 크기예요') >= 0);
assert.ok(m.matchPet(Object.assign({}, user, { wantSize: ['중형'] }), byId.S001).good.indexOf('원하는 크기예요') < 0);

// 준비도 점수: 80점부터 좋아요, 50점부터 구경, 그 아래는 준비 가이드만
var best = {};
m.READY_ITEMS.forEach(function (it) { best[it.key] = it.options[0][0]; });
var pick = function (change) { return Object.assign({}, best, change); };
assert.strictEqual(m.readinessScore(best), 100);
assert.strictEqual(m.readinessLevel(best), 'like');
// 세부 점수: 매달 "빠듯" 15 + 처음 "지원금" 12 + 병원비 "그때그때" 7 → 25+15+12+7+15 = 74
assert.strictEqual(m.readinessScore(pick({ costMonth: '빠듯하지만 낼 수 있어요', costInit: '지원금을 받으면 낼 수 있어요', costVet: '그때그때 마련할게요' })), 74);
// 87점이어도 가족 알레르기 확인 전이면 좋아요 불가 (필수 조건)
var noAllergyCheck = pick({ familyOk: '동의했지만 알레르기는 확인 전이에요', moving: '이사하지만 반려동물을 받는 집이에요' });
assert.strictEqual(m.readinessScore(noAllergyCheck), 80);
assert.strictEqual(m.readinessLevel(noAllergyCheck), 'view');
assert.strictEqual(m.readinessLevel(pick({ costMonth: '어려워요' })), 'view', '매달 비용이 어려우면 좋아요 불가');
assert.strictEqual(m.readinessLevel(pick({ costInit: '지원금을 받으면 낼 수 있어요' })), 'like', '92점, 필수 조건 충족');
assert.strictEqual(m.readinessLevel(pick({ costMonth: '어려워요', familyOk: '아직 동의 전이에요', moving: '아직 몰라요' })), 'guide');
// 함께 살면 생기는 일의 필수 조건: 100점이어도 반려동물 금지 집이거나 아이 알레르기가 있으면 좋아요 불가
assert.strictEqual(m.readinessLevel(pick({ petAllowed: '금지인 곳이에요' })), 'view', '반려동물 금지 집');
assert.strictEqual(m.readinessLevel(pick({ petAllowed: '아직 확인 전이에요' })), 'like', '확인 전은 조언만');
assert.strictEqual(m.readinessLevel(pick({ kids: '미취학 아이가 있어요', kidsAllergy: '있어요' })), 'view', '아이 알레르기');
assert.strictEqual(m.readinessLevel(pick({ kids: '없어요', kidsAllergy: '있어요' })), 'like', '아이가 없으면 알레르기 답은 보지 않음');
assert.deepStrictEqual(m.careBlocks(pick({ petAllowed: '금지인 곳이에요', kids: '초등학생 이상이 있어요', kidsAllergy: '있어요' })).map(function (c) { return c.key; }), ['petAllowed', 'kidsAllergy']);

// 첫해 비용: 개 = 첫 진료(초진+혈액+종합백신) + 용품 10~20만 + (매달 9.4만 + 병원비 4.1만) x 12 - 지원금 최대 15만
var dog = m.costEstimate('개');
assert.strictEqual(dog.visit, 10520 + 86502 + 26337);
assert.deepStrictEqual(dog.firstYear, [dog.visit + 100000 + 1620000 - 150000, dog.visit + 200000 + 1620000]);
assert.strictEqual(m.costEstimate('상관없음').species, '개');

// 소개 문장에는 찾은 태그 문장만 들어간다
assert.strictEqual(m.introOf(byId.S012), '안녕, 나는 2살 믹스견이야.');
assert.strictEqual(m.introOf(byId.S003), '안녕, 나는 1살 코리안숏헤어야. 사람을 좋아해.');
assert.strictEqual(m.introOf(byId.S001), '안녕, 나는 3살 믹스견이야. 사람을 좋아해. 활발하면서도 차분한 면이 있어.', '활발·차분이 같이 있으면 한 문장으로');

// AI 소개 사실 검사: 공고에 없는 성격·건강·숫자, 원문에 없는 근거는 버린다
global.TRAIT_WORDS = m.TRAIT_WORDS; global.HEALTH_WORDS = m.HEALTH_WORDS; global.hasTag = m.hasTag; global.contains = m.contains;

// 실제 공고처럼 띄어쓰기가 없어도 성격과 건강을 찾는다
var nospace = m.normalizeAnimal({ desertionNo: 'R2', kindFullNm: '[개] 믹스견', age: '2017(년생)', weight: '6.5(Kg)', specialMark: '백내장,겁이많으나온순함,뒷다리가불편함,서구1-63' }, today);
assert.ok(m.hasTag(nospace, '겁 많음') && m.hasTag(nospace, '차분함'));
assert.strictEqual(nospace.healthText, '백내장, 뒷다리가불편함');
var ai = require('../js/ai.js');
var calm = byId.S011; // "차분하고 아이를 좋아함", 9살, 3.2kg
assert.strictEqual(ai.checkIntro(calm, { intro: '안녕, 난 9살 말티즈야. 차분하고 아이들을 좋아해.', evidence: ['차분하고 아이를 좋아함'] }), null);
assert.ok(ai.checkIntro(calm, { intro: '안녕, 난 활발한 말티즈야. 산책을 정말 좋아해!', evidence: [] }).indexOf('성격') >= 0, '없는 성격은 버림');
assert.ok(ai.checkIntro(calm, { intro: '안녕, 난 피부병이 있는 말티즈야. 그래도 씩씩해.', evidence: [] }).indexOf('건강') >= 0, '없는 건강 정보는 버림');
assert.ok(ai.checkIntro(calm, { intro: '안녕, 난 5살 말티즈야. 조용한 편이야.', evidence: [] }).indexOf('숫자') >= 0, '틀린 나이는 버림');
assert.ok(ai.checkIntro(calm, { intro: '안녕, 난 말티즈야. 차분해.', evidence: ['사람을 잘 따름'] }).indexOf('근거') >= 0, '원문에 없는 근거는 버림');
assert.strictEqual(ai.checkIntro(nospace, { intro: '난 9살이고 6.5kg인 믹스견이야. 백내장이 있고 겁이 많으나 온순하며 뒷다리가 불편해.', evidence: ['겁이많으나온순함'] }), null, '띄어쓰기만 다른 근거는 통과');
assert.strictEqual(ai.checkIntro(byId.S004, { intro: '안녕, 난 10살 푸들이야. 지금 피부병 치료 중이라 약을 챙겨 줘야 해.', evidence: ['피부병 치료 중'] }), null, '공고에 있는 건강 정보는 통과');

// 빠뜨림 검사: 공고에 건강 문제가 있는데 소개에서 빠지면 버린다
assert.ok(ai.checkIntro(nospace, { intro: '난 9살이고 6.5kg인 믹스견이야. 겁이 많으나 온순해.', evidence: [] }).indexOf('빠뜨림') >= 0, '백내장·뒷다리 불편을 빠뜨리면 버림');
assert.ok(ai.checkIntro(nospace, { intro: '난 9살 믹스견이야. 백내장이 있고 겁이 많으나 온순해.', evidence: [] }).indexOf('뒷다리가불편함') >= 0, '하나만 말해도 버림');
assert.ok(ai.checkIntro(byId.S004, { intro: '안녕, 난 10살 푸들이야. 조용한 편이야.', evidence: [] }).indexOf('빠뜨림') >= 0, '피부병 치료 중을 빠뜨리면 버림');

// 보호소 줄임말: 원문은 그대로 두고 뜻만 붙인다. 긴 말이 먼저(동시입소 > 입소), "2두"는 "2마리"
var parts = ai.explainParts('2두동시입소,진드기도포');
assert.strictEqual(parts.map(function (p) { return p.text; }).join(''), '2두동시입소,진드기도포', '원문 글자는 그대로');
assert.deepStrictEqual(parts.filter(function (p) { return p.mean; }).map(function (p) { return p.text + '=' + p.mean; }),
    ['2두=2마리', '동시입소=함께 보호소에 들어옴', '진드기도포=진드기 약을 바름']);
assert.deepStrictEqual(ai.explainParts('사람을 잘 따름'), [{ text: '사람을 잘 따름' }], '줄임말이 없으면 그대로');
assert.deepStrictEqual(ai.explainParts('건전지'), [{ text: '건전지' }], '다른 낱말 속의 "전지"는 줄임말이 아님');
assert.strictEqual(ai.explainParts('우전지 파행')[0].mean, '오른쪽 앞다리', '좌우가 붙은 말이 먼저');
assert.strictEqual(ai.explainParts('전지 상처')[0].mean, '앞다리');
assert.ok(ai.aiPrompt(m.normalizeAnimal({ desertionNo: 'R3', kindFullNm: '[개] 믹스견', specialMark: '2두동시입소,진드기도포' }, today)).indexOf('줄임말 뜻: 2두 = 2마리') >= 0, 'AI에 뜻을 같이 준다');
var three = m.normalizeAnimal({ desertionNo: 'R5', kindFullNm: '[개] 믹스견', age: '2025(년생)', weight: '3(Kg)', specialMark: '3두동시입소,진드기도포' }, today);
assert.strictEqual(ai.checkIntro(three, { intro: '난 1살이고 3kg인 믹스견이야. 친구 2마리와 같이 들어왔고 진드기 약도 발랐어.', evidence: [] }), null, '3두 = 나 + 친구 2마리');
assert.ok(ai.checkIntro(three, { intro: '난 1살이고 3kg인 믹스견이야. 친구 5마리와 같이 들어왔어.', evidence: [] }).indexOf('숫자') >= 0);
// 줄임말을 쉬운 말로 풀면(파행 → 다리를 절며) 건강 정보로 막지 않는다
var limp = m.normalizeAnimal({ desertionNo: 'R4', kindFullNm: '[개] 믹스견', age: '2023(년생)', specialMark: '후지 파행' }, today);
assert.strictEqual(ai.checkIntro(limp, { intro: '안녕, 난 믹스견이야. 뒷다리를 절며 걸어.', evidence: ['후지 파행'] }), null);

console.log('모든 검사 통과 (' + pets.length + '마리)');
