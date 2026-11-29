// 매칭 화면의 "입양 후 가까운 곳": 내 위치 근처 동물병원(반려동물 동반 가능 문화시설 데이터)과 동물등록 대행업체
var afterCache = {};

function enc(s) { return encodeURIComponent(s); }

// 카카오로 내 위치의 시도·시군구 이름을 얻는다
function regionOf(loc) {
    return loadKakao().then(function () {
        return new Promise(function (resolve) {
            new kakao.maps.services.Geocoder().coord2RegionCode(loc.lng, loc.lat, function (res, status) {
                if (status !== kakao.maps.services.Status.OK) return resolve(null);
                var r = res.find(function (x) { return x.region_type === 'B'; }) || res[0];
                resolve({ sido: r.region_1depth_name, sigungu: r.region_2depth_name });
            });
        });
    });
}

function nearbyHospitals(loc, region) {
    var c = window.CONFIG;
    var url = c.apis.petPlaces + '?page=1&perPage=1000&returnType=JSON&serviceKey=' + enc(c.serviceKey) +
        '&cond' + enc('[시도 명칭::EQ]') + '=' + enc(region.sido) +
        '&cond' + enc('[카테고리3::EQ]') + '=' + enc('동물병원');
    return fetch(url).then(function (res) { return res.json(); }).then(function (json) {
        return (json.data || []).map(function (p) {
            var place = { name: p['시설명'], addr: p['도로명주소'] || p['지번주소'], tel: p['전화번호'], hours: p['운영시간'], lat: +p['위도'], lng: +p['경도'] };
            place.km = distanceKm(loc, place);
            return place;
        }).filter(function (p, i, list) {
            // 같은 병원이 데이터에 두 번 들어 있는 경우가 있어 이름+주소로 한 번만 남긴다
            return p.km !== null && !isNaN(p.km) &&
                list.findIndex(function (q) { return q.name === p.name && q.addr === p.addr; }) === i;
        }).sort(function (a, b) { return a.km - b.km; }).slice(0, 3);
    });
}

// 등록대행업체 정보에는 좌표가 없어서, 같은 시군구에 있는 업체를 보여 준다
function nearbyAgencies(region) {
    var c = window.CONFIG;
    var url = c.apis.agencies + '?serviceKey=' + enc(c.serviceKey) + '&_type=json&pageNo=1&numOfRows=50&addr=' + enc(region.sigungu);
    return fetch(url).then(function (res) { return res.json(); }).then(function (json) {
        var items = json.response.body.items.item || [];
        return [].concat(items).filter(function (a) { return (a.orgAddr || '').indexOf(region.sido) === 0; })
            .slice(0, 3).map(function (a) {
                return { name: a.orgNm, addr: (a.orgAddr + ' ' + (a.orgAddrDtl || '')).trim(), tel: a.tel };
            });
    });
}

function afterAdoptionInfo(loc) {
    var key = loc.lat.toFixed(3) + ',' + loc.lng.toFixed(3);
    if (!afterCache[key]) {
        afterCache[key] = regionOf(loc).then(function (region) {
            if (!region) return null;
            return Promise.all([
                nearbyHospitals(loc, region).catch(function () { return []; }),
                nearbyAgencies(region).catch(function () { return []; })
            ]).then(function (r) { return { region: region, hospitals: r[0], agencies: r[1] }; });
        }).catch(function () { return null; });
    }
    return afterCache[key];
}
