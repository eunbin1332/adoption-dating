// 유기동물 공고를 가져온다. config.js에 인증키가 있으면 공공데이터 API를 부르고,
// 키가 없거나 호출이 실패하면 샘플 데이터로 대신한다.
// 구조동물 공고에는 보호소 좌표가 없어서, 동물보호센터 정보의 좌표를 보호소 번호(careRegNo)로 붙인다.

function callDataGoKr(url, rows) {
    return fetch(url + '?serviceKey=' + encodeURIComponent(window.CONFIG.serviceKey) +
        '&_type=json&pageNo=1&numOfRows=' + rows + (url.indexOf('abandonment') >= 0 ? '&state=protect' : ''))
        .then(function (res) {
            if (!res.ok) throw new Error('응답 ' + res.status);
            return res.json();
        })
        .then(function (json) {
            var item = json.response.body.items.item || [];
            return Array.isArray(item) ? item : [item];
        });
}

function loadAnimals() {
    var config = window.CONFIG || {};
    var apis = config.apis || {};
    if (!config.serviceKey || !apis.animals) {
        return Promise.resolve({ items: SAMPLE_ANIMALS, source: 'sample' });
    }
    // 보호 중인 최신 공고 1000건과 전국 보호소 목록을 함께 받는다
    var shelters = apis.shelters ? callDataGoKr(apis.shelters, 1000).catch(function () { return []; }) : Promise.resolve([]);
    return Promise.all([callDataGoKr(apis.animals, 1000), shelters])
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
