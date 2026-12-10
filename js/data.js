// 유기동물 공고를 가져온다. config.js에 인증키가 있으면 공공데이터 API를 부르고,
// 키가 없거나 호출이 실패하면 샘플 데이터로 대신한다.
// 구조동물 공고에는 보호소 좌표가 없어서, 동물보호센터 정보의 좌표를 보호소 번호(careRegNo)로 붙인다.

function callPage(url, rows, page, extra) {
    return fetch(url + '?serviceKey=' + encodeURIComponent(window.CONFIG.serviceKey) +
        '&_type=json&pageNo=' + page + '&numOfRows=' + rows + (extra || ''))
        .then(function (res) {
            if (!res.ok) throw new Error('응답 ' + res.status);
            return res.json();
        })
        .then(function (json) {
            var body = json.response.body;
            var item = (body.items && body.items.item) || [];
            return { items: Array.isArray(item) ? item : [item], total: +body.totalCount || 0 };
        });
}

function callDataGoKr(url, rows) {
    return callPage(url, rows, 1).then(function (r) { return r.items; });
}

// yyyymmdd
function ymd(d) {
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}

// 보호 중인 공고를 최근 3개월 치 전부 받는다.
// 날짜를 주지 않으면 API가 최근 몇 주 치만 주고, 한 번에 최대 1,000건이라 첫 쪽에서 전체 수를 보고 나머지 쪽을 한꺼번에 부른다.
var ANIMAL_MONTHS = 3;
function loadProtected(url) {
    var end = new Date();
    var begin = new Date(end); begin.setMonth(begin.getMonth() - ANIMAL_MONTHS);
    var extra = '&state=protect&bgnde=' + ymd(begin) + '&endde=' + ymd(end);
    return callPage(url, 1000, 1, extra).then(function (first) {
        var pages = Math.min(Math.ceil(first.total / 1000), 20);
        var rest = [];
        for (var p = 2; p <= pages; p++) {
            // 한 쪽이 실패해도 받은 만큼은 보여 준다
            rest.push(callPage(url, 1000, p, extra).then(function (r) { return r.items; }).catch(function () { return []; }));
        }
        return Promise.all(rest).then(function (more) {
            var seen = {};
            return first.items.concat.apply(first.items, more).filter(function (a) {
                if (seen[a.desertionNo]) return false;
                return (seen[a.desertionNo] = true);
            });
        });
    });
}

function loadAnimals() {
    var config = window.CONFIG || {};
    var apis = config.apis || {};
    if (!config.serviceKey || !apis.animals) {
        return Promise.resolve({ items: SAMPLE_ANIMALS, source: 'sample' });
    }
    // 보호 중인 최근 3개월 공고 전부와 전국 보호소 목록을 함께 받는다
    var shelters = apis.shelters ? callDataGoKr(apis.shelters, 1000).catch(function () { return []; }) : Promise.resolve([]);
    return Promise.all([loadProtected(apis.animals), shelters])
        .then(function (res) {
            var where = {};
            res[1].forEach(function (s) { if (s.lat && s.lng) where[s.careRegNo] = s; });
            res[0].forEach(function (a) {
                var s = where[a.careRegNo];
                if (s) { a.careLat = +s.lat; a.careLng = +s.lng; }
            });
            return { items: res[0], source: 'api' };
        })
        .catch(function (err) {
            return { items: SAMPLE_ANIMALS, source: 'sample', error: err.message };
        });
}
