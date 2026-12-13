// 공고를 카드에 쓰는 모양으로 바꾸고, 사용자와 얼마나 맞는지 이유와 함께 계산한다.
// 카드에는 매칭 점수와 항목별 점수·이유("기준 보기"), "잘 맞는 점 / 확인할 점"을 보여 주고, 점수가 높은 순서로 카드를 낸다.

// 성격 태그는 이 10개로만 고정한다. 공고 문구에서 찾을 때도, 보호소가 입력할 때도 같은 말을 쓴다.
var TRAIT_WORDS = [
    { tag: '사람 좋아함', words: ['사람을 잘 따', '사람을 좋아', '사람 좋아', '애교'] },
    { tag: '낯가림', words: ['낯가림', '낯을 가', '경계'] },
    { tag: '겁 많음', words: ['겁이 많', '겁 많', '소심', '숨어'] },
    { tag: '활발함', words: ['활발', '에너지', '산책을 좋아', '장난이 많'] },
    { tag: '차분함', words: ['차분', '얌전', '조용', '온순'] },
    { tag: '다른 개와 잘 지냄', words: ['다른 강아지와 잘', '다른 개와 잘'] },
    { tag: '고양이와 잘 지냄', words: ['고양이와 잘'] },
    { tag: '아이와 잘 지냄', words: ['아이를 좋아', '아이와 잘'] },
    { tag: '혼자 있기 힘들어함', words: ['분리불안', '혼자 있으면'] },
    { tag: '짖음 많음', words: ['짖음', '많이 짖'] }
];
var HEALTH_WORDS = ['치료', '피부병', '질환', '기침', '골절', '심장사상충', '허피스', '파보', '홍역', '상처',
    '백내장', '불편', '절뚝', '종양', '마비', '실명', '슬개골', '탈구', '결막염', '외상', '탈모', '빈혈'];

// 공고 문구는 띄어쓰기가 제각각이라("겁이많으나") 공백을 빼고 비교한다
function squash(s) { return (s || '').replace(/\s+/g, ''); }
function contains(text, word) { return squash(text).indexOf(squash(word)) >= 0; }

// 사용자가 "원하는 성격"으로 고를 수 있는 태그. 부정적인 태그는 고르게 하지 않는다.
var WANT_TAGS = ['사람 좋아함', '활발함', '차분함', '다른 개와 잘 지냄', '고양이와 잘 지냄', '아이와 잘 지냄'];

// ---------- 비용 ----------
// 매달 드는 비용 (병원비 제외). 농림축산식품부 2025 반려동물 양육현황 조사: 월평균 12.1만 원 중 병원비 3.7만 원.
// 개(13.5만)·고양이(9.2만)는 전체와 같은 비율로 병원비를 나눴다고 가정한 추정값이다.
var MONTHLY_COST = { '개': 94000, '고양이': 64000 };
var MONTHLY_VET = { '개': 41000, '고양이': 28000 };
// 첫 진료: 농림축산식품부 2025 동물병원 진료비 조사 평균 (초진 진찰료, 종합백신, 혈액화학 검사)
var FIRST_VISIT = { checkup: 10520, blood: 86502, vaccine: { '개': 26337, '고양이': 39478 } };
// 용품(이동장·목줄·식기·방석·배변용품, 고양이는 화장실·모래·스크래처)은 공식 통계가 없어 시중 가격 기준 참고 범위로 둔다
var SUPPLIES = [100000, 200000];
var SUBSIDY_MAX = 150000; // 지자체 보호소 입양비 지원 최대 금액 (지역마다 다름)

// ---------- 준비도 점수 (100점) ----------
// 항목마다 답을 단계로 나눠 세부 점수를 준다. 배점은 양육 포기·파양 이유 통계를 참고해 정한 첫 기준이다.
var READY_ITEMS = [
    {
        key: 'costMonth', label: '매달 비용', max: 25, need: 15,
        options: [['여유 있게 낼 수 있어요', 25], ['빠듯하지만 낼 수 있어요', 15], ['어려워요', 0]],
        why: '양육 포기를 고민한 이유 2위가 "예상보다 많은 지출"(22.2%)이에요. 사료·간식 같은 비용은 매달, 10년 넘게 나가요.',
        tip: '매달 비용: 사료·간식·미용·용품을 꾸준히 쓸 수 있는지 계획해 보세요.'
    },
    {
        key: 'familyOk', label: '가족 동의·알레르기', max: 25, need: 25,
        options: [['모두 동의했고 알레르기도 없어요', 25], ['동의했지만 알레르기는 확인 전이에요', 10], ['아직 동의 전이에요', 0]],
        why: '보호소 입양 신청서는 가족 동의를 확인해요. 가족 알레르기는 해외 보호소 조사에서도 포기 이유 상위로 꼽혀요.',
        tip: '가족 모두의 동의와 알레르기 확인이 먼저예요.'
    },
    {
        key: 'costInit', label: '처음 비용', max: 20,
        options: [['바로 낼 수 있어요', 20], ['지원금을 받으면 낼 수 있어요', 12], ['아직 어려워요', 0]],
        why: '첫 진료와 용품에 약 22~34만 원이 들지만, 보호소 입양 시 최대 15만 원을 돌려받을 수 있어 매달 비용보다 낮게 뒀어요.',
        tip: '처음 비용: 첫 진료와 용품을 미리 준비하세요. 입양 후 6개월 안에 지원금을 신청할 수 있어요.'
    },
    {
        key: 'costVet', label: '병원비', max: 15,
        options: [['비상금이나 보험이 있어요', 15], ['그때그때 마련할게요', 7], ['어려워요', 0]],
        why: '평소엔 월 3~4만 원이지만 최근 2년 치료비는 평균 146만 원이에요(KB 2025). 보험·비상금으로 대비할 수 있어 15점이에요.',
        tip: '병원비: 반려동물 보험이나 비상금을 미리 준비하면 좋아요.'
    },
    {
        key: 'moving', label: '이사 계획', max: 15,
        options: [['1년 안에 이사 계획이 없어요', 15], ['이사하지만 반려동물을 받는 집이에요', 10], ['아직 몰라요', 5], ['이사하는데 확인 전이에요', 0]],
        why: '주거·이사는 보호소 포기 이유 상위예요(미국 보호소 기록 18%, 2위). 새 집이 반려동물을 받아 주는지가 중요해요.',
        tip: '이사할 집이 반려동물을 받아 주는지 미리 확인하세요.'
    }
];
var READY_LIKE = 80;  // 이 점수부터 좋아요 (가족 동의 25점, 매달 비용 15점 이상도 함께 필요)
var READY_VIEW = 50;  // 이 점수부터 카드 구경

function itemPoints(item, value) {
    var o = item.options.find(function (x) { return x[0] === value; });
    return o ? o[1] : 0;
}

function readinessBreakdown(p) {
    return READY_ITEMS.map(function (item) {
        var points = itemPoints(item, p[item.key]);
        return { item: item, points: points, short: item.need !== undefined && points < item.need };
    });
}

function readinessScore(p) {
    return readinessBreakdown(p).reduce(function (s, r) { return s + r.points; }, 0);
}

// 함께 살면 생기는 일 중 입양 자체가 안 되는 답: 점수와 상관없이 해결할 때까지 좋아요를 막는다
// (나머지 문항은 점수에도 조건에도 넣지 않고 결과 조언과 보호소 전달에만 쓴다)
var CARE_MUST = [
    { key: 'petAllowed', bad: '금지인 곳이에요', label: '반려동물 허용 집',
        tip: '반려동물 금지인 집에서는 입양할 수 없어요. 키워도 되는 집인지 먼저 해결한 뒤 질문지를 다시 해 주세요.' },
    { key: 'kidsAllergy', bad: '있어요', label: '아이 알레르기 확인', when: function (p) { return !!p.kids && p.kids !== '없어요'; },
        tip: '아이에게 동물 알레르기가 있으면 먼저 의사와 상담해 주세요. 함께 살아도 된다는 확인을 받은 뒤 다시 답해 주세요.' }
];
function careBlocks(p) {
    return CARE_MUST.filter(function (c) { return (!c.when || c.when(p)) && p[c.key] === c.bad; });
}

// 점수가 80점을 넘어도 필수 조건(가족 동의 완료, 매달 비용 빠듯 이상, 반려동물 허용 집, 아이 알레르기 없음)을 못 채우면 좋아요는 열리지 않는다
function readinessLevel(p) {
    var rows = readinessBreakdown(p);
    var s = rows.reduce(function (sum, r) { return sum + r.points; }, 0);
    var mustOk = rows.every(function (r) { return !r.short; }) && careBlocks(p).length === 0;
    if (s >= READY_LIKE && mustOk) return 'like';
    return s >= READY_VIEW ? 'view' : 'guide';
}

function costEstimate(species) {
    var s = species === '고양이' ? '고양이' : '개';
    var visit = FIRST_VISIT.checkup + FIRST_VISIT.blood + FIRST_VISIT.vaccine[s];
    var init = [visit + SUPPLIES[0], visit + SUPPLIES[1]];
    var year = MONTHLY_COST[s] * 12 + MONTHLY_VET[s] * 12;
    return {
        species: s,
        visit: visit,
        init: init,
        monthly: MONTHLY_COST[s],
        vetMonthly: MONTHLY_VET[s],
        firstYear: [init[0] + year - SUBSIDY_MAX, init[1] + year]
    };
}

function parseAge(ageText, nowYear) {
    var year = parseInt(ageText, 10);
    if (isNaN(year)) return null;
    return Math.max(0, nowYear - year);
}

function sizeOf(species, kg) {
    if (species === '고양이' || kg === null) return '소형';
    if (kg < 10) return '소형';
    if (kg < 25) return '중형';
    return '대형';
}

function findTraits(specialMark, shelterTags) {
    var traits = [];
    (shelterTags || []).forEach(function (tag) {
        traits.push({ tag: tag, source: '보호소 작성' });
    });
    var text = specialMark || '';
    TRAIT_WORDS.forEach(function (t) {
        if (traits.some(function (x) { return x.tag === t.tag; })) return;
        var hit = t.words.find(function (w) { return contains(text, w); });
        if (hit) traits.push({ tag: t.tag, source: '공고 내용', evidence: hit });
    });
    return traits;
}

function hasTag(pet, tag) {
    return pet.traits.some(function (t) { return t.tag === tag; });
}

function daysLeft(noticeEdt, today) {
    if (!noticeEdt || noticeEdt.length !== 8) return null;
    var end = new Date(+noticeEdt.slice(0, 4), +noticeEdt.slice(4, 6) - 1, +noticeEdt.slice(6, 8));
    var start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((end - start) / 86400000);
}

// 공고 한 건 → 카드용 객체. v2 응답은 kindFullNm에 "[개] 믹스견"이 오고, kindCd는 품종 코드(숫자)다.
function normalizeAnimal(item, today) {
    var kindText = item.kindFullNm || (item.upKindNm ? '[' + item.upKindNm + '] ' + item.kindNm : '') || '';
    var species = kindText.indexOf('고양이') >= 0 ? '고양이' : (kindText.indexOf('개') >= 0 ? '개' : '기타');
    var kg = parseFloat(item.weight);
    if (isNaN(kg)) kg = null;
    var age = parseAge(item.age, today.getFullYear());
    var traits = findTraits(item.specialMark, item.shelterTags);
    // 건강 이야기가 있으면 그 문장을 원문 그대로 꺼내 둔다
    var healthText = (item.specialMark || '').split(/[.,\n]/).map(function (s) { return s.trim(); })
        .filter(function (s) { return HEALTH_WORDS.some(function (w) { return contains(s, w); }); })
        .join(', ');

    // 활발함은 성격 태그로 정하고, 없으면 1살 미만만 "나이로 추정"한다. 품종으로는 추정하지 않는다.
    var active = traits.some(function (t) { return t.tag === '활발함'; });
    var calm = traits.some(function (t) { return t.tag === '차분함'; });
    var energy = null, energySource = null;
    if (active || calm) { energy = active && calm ? 1 : (active ? 2 : 0); energySource = '성격 정보'; }
    else if (age === 0) { energy = 2; energySource = '나이로 추정'; }

    return {
        raw: item,
        id: item.desertionNo,
        species: species,
        kindName: kindText.replace(/^\[[^\]]*\]\s*/, '') || species,
        ageText: item.age || '',
        age: age,
        stage: age === null ? '성체' : (age < 1 ? '어린' : (age >= 7 ? '노령' : '성체')),
        kg: kg,
        size: sizeOf(species, kg),
        sex: { M: '수컷', F: '암컷' }[item.sexCd] || '성별 모름',
        neuter: item.neuterYn || 'U',
        specialMark: item.specialMark || '',
        traits: traits,
        healthText: healthText || null,
        energy: energy,
        energySource: energySource,
        dday: daysLeft(item.noticeEdt, today),
        // https 사이트에서 http 사진은 막혀서 https로 바꾼다 (같은 주소가 https로도 열림)
        photo: (item.popfile1 || item.popfile || '').replace(/^http:/, 'https:'),
        careNm: item.careNm || '',
        careTel: item.careTel || '',
        careAddr: item.careAddr || '',
        lat: item.careLat || null,
        lng: item.careLng || null
    };
}

function distanceKm(a, b) {
    if (!a || !b || a.lat === null || b.lat === null) return null;
    var r = Math.PI / 180;
    var dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// 매칭 점수: 사용자의 설문 답과 동물의 공고 정보를 항목마다 비교한다 (100점).
// 배점 근거: 미국 보호소 입양견 반환 1,627건(Powell 외, Scientific Reports 2021) 중 "사람과 동물의 궁합" 이유의 비율.
//   행동 문제 36.1% + 시간 부족 4.2% → 활동량 30 + 외출 시간 20, 기존 동물과 안 맞음 18.3% → 다른 동물 25,
//   기대와 다름 7.4% + 책임이 너무 큼 3.0% → 키운 경험 15, 집·마당 부족 1.8% + 너무 큼 0.9% → 집 형태 5, 선호 5.
//   비용·알레르기·이사·집주인 문제는 동물과 상관없는 사람 쪽 이유라 준비 확인(READY_ITEMS)에서 본다.
// parts에는 항목마다 받은 점수, 만점, 한 줄 이유를 담아 카드의 "기준 보기"에 그대로 보여 준다.
function matchPet(user, pet) {
    var good = [], check = [], parts = [];
    var petWord = pet.species === '고양이' ? '고양이' : pet.size + '견';
    function part(label, max, got, why) { parts.push({ label: label, max: max, got: got, why: why }); }

    // 활동량 (30). 고양이는 산책 대신 실내 놀이라 산책 시간과 비교하지 않는다.
    if (pet.energy === null) { part('활동량', 30, 15, '공고에 활동량 정보가 없어 중간 점수'); check.push('활동량 정보 없음 · 보호소에 물어보기'); }
    else if (pet.species === '고양이') { part('활동량', 30, 30, '고양이는 산책이 필요 없어요'); }
    else {
        var gap = pet.energy - user.walk;
        var note = pet.energySource === '나이로 추정' ? ' (나이로 추정)' : '';
        if (gap <= 0) { part('활동량', 30, 30, '산책 시간이 활동량에 충분해요' + note); good.push('산책 시간과 활동량이 잘 맞아요' + note); }
        else if (gap === 1) { part('활동량', 30, 15, '산책이 조금 부족해요' + note); check.push('산책이 조금 더 필요할 수 있어요' + note); }
        else { part('활동량', 30, 0, '활발한 아이라 산책이 많이 부족해요' + note); check.push('산책을 많이 해야 하는 아이예요' + note); }
    }

    // 집 형태 (5): 반환 이유 중 집·마당 부족과 "너무 큼"은 2.7%뿐이라 작게 둔다
    var houseTable = { '원룸': { '소형': 5, '중형': 2, '대형': 0 }, '아파트': { '소형': 5, '중형': 4, '대형': 2 }, '마당': { '소형': 5, '중형': 5, '대형': 5 } };
    var house = pet.species === '고양이' ? 5 : houseTable[user.house][pet.size];
    part('집 형태', 5, house, user.house + ' · ' + petWord);
    if (house >= 4) good.push(user.house + '에 맞는 ' + petWord);
    else check.push(user.house + '에는 큰 편인 ' + petWord);

    // 함께 있는 시간 (20)
    var away = user.awayHours, time, timeWhy;
    if (hasTag(pet, '혼자 있기 힘들어함') && away > 4) { time = 0; timeWhy = '혼자 있기 힘들어하는 아이 · 외출 ' + away + '시간'; check.push('혼자 있기 힘들어해요 · 외출 ' + away + '시간'); }
    else if (away <= 4) { time = 20; timeWhy = '외출 ' + away + '시간이라 함께 있는 시간이 넉넉해요'; good.push('집에 있는 시간이 넉넉해요'); }
    else if (pet.stage === '어린') { time = away <= 8 ? 4 : 0; timeWhy = '어린 아이 · 외출 ' + away + '시간'; check.push('어린 아이는 ' + away + '시간 혼자 있기 힘들어요'); }
    else if (pet.species === '고양이') { time = away <= 8 ? 18 : 12; timeWhy = '고양이 · 외출 ' + away + '시간'; if (away > 8) check.push('외출이 길어요 · 외출 ' + away + '시간'); }
    else if (away <= 8) { time = 14; timeWhy = '외출 ' + away + '시간'; }
    else { time = 6; timeWhy = '외출 ' + away + '시간으로 혼자 있는 시간이 길어요'; check.push('외출이 길어 혼자 있는 시간이 많아요'); }
    part('외출 시간', 20, time, timeWhy);

    // 경험 (15): 기대와 다름·책임이 너무 큼
    if (pet.healthText) check.push('건강: ' + pet.healthText + ' (공고 원문)');
    if (user.firstTime && (pet.energy === 2 || pet.healthText)) {
        part('키운 경험', 15, 5, '처음 키우는데 ' + (pet.healthText ? '건강 관리가 필요한 아이' : '활발한 아이'));
        check.push('처음 키우기엔 손이 많이 갈 수 있어요');
    } else {
        part('키운 경험', 15, 15, user.firstTime ? '처음 키워도 무난해요' : '키워 본 경험이 있어요');
        if (user.firstTime && pet.energy !== null) good.push('처음 키우는 분께도 무난해요');
    }

    // 이미 키우는 동물 (25): 반환 이유 2위 "기존 동물과 안 맞음" 18.3%. 키우는 동물이 없으면 만점
    if (user.otherPet === '없음') part('다른 동물', 25, 25, '키우는 동물이 없어요');
    else {
        var friendTag = user.otherPet === '개' ? '다른 개와 잘 지냄' : '고양이와 잘 지냄';
        if (hasTag(pet, friendTag)) { part('다른 동물', 25, 25, '공고에 "' + friendTag + '"'); good.push(friendTag); }
        else { part('다른 동물', 25, 10, user.otherPet + '와 지내는지 공고에 없어요'); check.push(user.otherPet + '와 지내는지 확인 필요'); }
    }

    // 선호 (5). 크기는 여러 개 고를 수 있다.
    var sizes = [].concat(user.wantSize || '상관없음'), want = 0, wantWhy = [];
    if (sizes.indexOf('상관없음') >= 0 || sizes.indexOf(pet.size) >= 0) {
        want += 3; wantWhy.push('크기 맞음');
        if (sizes.indexOf('상관없음') < 0) good.push('원하는 크기예요');
    } else wantWhy.push('원하는 크기가 아니에요');
    var liked = (user.wantTags || []).filter(function (tag) { return hasTag(pet, tag); });
    if (liked.length) { want += 2; wantWhy.push('원하는 성격: ' + liked.join(', ')); good.push('원하는 성격: ' + liked.join(', ')); }
    part('원하는 상대', 5, want, wantWhy.join(' · '));

    var score = parts.reduce(function (s, p) { return s + p.got; }, 0);
    return { score: score, parts: parts, good: good, check: check };
}

// 사용자에게 보여 줄 카드 목록: 종류와 거리로 거르고, 맞는 순서로 정렬한다.
// 나이 많은 아이와 공고 마감이 가까운 아이는 순서만 조금 앞으로 당긴다.
function rankPets(user, pets) {
    return pets
        .filter(function (p) { return user.wantSpecies === '상관없음' || p.species === user.wantSpecies; })
        .map(function (p) {
            var km = distanceKm(user.loc, p);
            var m = matchPet(user, p);
            if (km === null) m.check.push('거리 정보 없음');
            var boost = (p.stage === '노령' ? 3 : 0) + (p.dday !== null && p.dday <= 3 ? 3 : 0);
            return { pet: p, km: km, match: m, order: m.score + boost };
        })
        // 거리를 모르는 아이는 반경 안인지 알 수 없어 카드에서 뺀다 (내 매칭 목록에서는 keepUnknown으로 남긴다)
        .filter(function (r) { return r.km === null ? !!user.keepUnknown : r.km <= user.maxKm; })
        .sort(function (a, b) { return b.order - a.order; });
}

// 이 아이를 데려오면 따로 생길 수 있는 비용 안내
function costNotes(pet) {
    var notes = [];
    if (pet.neuter === 'N') notes.push('중성화 수술비가 처음에 더 들 수 있어요 (병원마다 차이가 커요)');
    if (pet.neuter === 'U') notes.push('중성화 여부를 보호소에 확인하세요');
    if (pet.stage === '노령') notes.push('나이가 많아 병원비가 더 들 수 있어요');
    if (pet.healthText) notes.push('건강 문제로 병원비가 들 수 있어요 (공고: ' + pet.healthText + ')');
    if (pet.size === '대형') notes.push('대형견은 사료비가 평균보다 더 들어요');
    return notes;
}

// AI 연결 전 임시 소개. 공고에 있는 값과 찾은 성격 태그만 쓴다.
var TAG_SENTENCE = {
    '사람 좋아함': '사람을 좋아해.', '낯가림': '처음엔 낯을 가려.', '겁 많음': '겁이 좀 많아.',
    '활발함': '활발한 편이야.', '차분함': '차분한 편이야.', '다른 개와 잘 지냄': '다른 강아지와 잘 지내.',
    '고양이와 잘 지냄': '고양이 친구와도 잘 지내.', '아이와 잘 지냄': '아이들을 좋아해.',
    '혼자 있기 힘들어함': '혼자 있는 건 아직 힘들어.', '짖음 많음': '가끔 많이 짖어.'
};
function introOf(pet) {
    var who = pet.age === 0 ? '아기 ' + pet.kindName : (pet.age === null ? pet.kindName : pet.age + '살 ' + pet.kindName);
    var last = who.charCodeAt(who.length - 1);
    var ending = last >= 0xAC00 && last <= 0xD7A3 && (last - 0xAC00) % 28 !== 0 ? '이야.' : '야.';
    var both = hasTag(pet, '활발함') && hasTag(pet, '차분함');
    var lines = pet.traits.map(function (t) {
        if (both && t.tag === '활발함') return '활발하면서도 차분한 면이 있어.';
        if (both && t.tag === '차분함') return null;
        return TAG_SENTENCE[t.tag];
    }).filter(Boolean);
    return ['안녕, 나는 ' + who + ending].concat(lines).join(' ');
}

if (typeof module !== 'undefined') {
    module.exports = { TRAIT_WORDS: TRAIT_WORDS, HEALTH_WORDS: HEALTH_WORDS, hasTag: hasTag, contains: contains, normalizeAnimal: normalizeAnimal, matchPet: matchPet, rankPets: rankPets, distanceKm: distanceKm, costNotes: costNotes, costEstimate: costEstimate, READY_ITEMS: READY_ITEMS, CARE_MUST: CARE_MUST, careBlocks: careBlocks, readinessBreakdown: readinessBreakdown, readinessScore: readinessScore, readinessLevel: readinessLevel, introOf: introOf, daysLeft: daysLeft };
}
