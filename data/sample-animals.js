// 시연용 샘플 데이터. 실제 공고가 아니며, 구조동물 조회 서비스 응답과 같은 모양으로 만들었다.
// careLat/careLng(보호소 좌표)와 shelterTags(보호소 작성 성격)는 API에 없는 값이라 샘플에만 있다.
var SAMPLE_SHELTERS = {
    A: { careNm: '샘플 보호소 A (부산 연제구)', careTel: '000-0000-0001', careAddr: '부산광역시 연제구 (샘플 주소)', careLat: 35.1796, careLng: 129.0756 },
    B: { careNm: '샘플 보호소 B (부산 중구)', careTel: '000-0000-0002', careAddr: '부산광역시 중구 (샘플 주소)', careLat: 35.1009, careLng: 129.0300 },
    C: { careNm: '샘플 보호소 C (부산 기장군)', careTel: '000-0000-0003', careAddr: '부산광역시 기장군 (샘플 주소)', careLat: 35.2440, careLng: 129.2180 },
    D: { careNm: '샘플 보호소 D (울산 남구)', careTel: '000-0000-0004', careAddr: '울산광역시 남구 (샘플 주소)', careLat: 35.5384, careLng: 129.3114 }
};

var SAMPLE_ANIMALS = [
    { desertionNo: 'S001', shelter: 'A', kindCd: '[개] 믹스견', age: '2023(년생)', weight: '7.2(Kg)', sexCd: 'F', neuterYn: 'Y', noticeEdt: '20261202', specialMark: '사람을 잘 따르고 산책을 좋아함. 온순함' },
    { desertionNo: 'S002', shelter: 'A', kindCd: '[개] 진도견', age: '2018(년생)', weight: '18(Kg)', sexCd: 'M', neuterYn: 'N', noticeEdt: '20261210', specialMark: '경계심이 있으나 얌전함', shelterTags: ['낯가림', '차분함', '다른 개와 잘 지냄'] },
    { desertionNo: 'S003', shelter: 'B', kindCd: '[고양이] 코리안숏헤어', age: '2025(년생)', weight: '3.1(Kg)', sexCd: 'F', neuterYn: 'Y', noticeEdt: '20261205', specialMark: '애교 많고 사람을 좋아함' },
    { desertionNo: 'S004', shelter: 'B', kindCd: '[개] 푸들', age: '2016(년생)', weight: '4.5(Kg)', sexCd: 'M', neuterYn: 'Y', noticeEdt: '20261201', specialMark: '피부병 치료 중. 조용한 편' },
    { desertionNo: 'S005', shelter: 'C', kindCd: '[개] 믹스견', age: '2026(60일미만)', weight: '2.0(Kg)', sexCd: 'M', neuterYn: 'N', noticeEdt: '20261208', specialMark: '형제와 함께 구조됨' },
    { desertionNo: 'S006', shelter: 'C', kindCd: '[개] 래브라도 리트리버', age: '2021(년생)', weight: '28(Kg)', sexCd: 'F', neuterYn: 'Y', noticeEdt: '20261212', specialMark: '활발하고 에너지가 넘침. 다른 강아지와 잘 지냄' },
    { desertionNo: 'S007', shelter: 'A', kindCd: '[고양이] 믹스묘', age: '2019(년생)', weight: '4.8(Kg)', sexCd: 'M', neuterYn: 'Y', noticeEdt: '20261203', specialMark: '겁이 많아 숨어 있음' },
    { desertionNo: 'S008', shelter: 'B', kindCd: '[개] 믹스견', age: '2022(년생)', weight: '12(Kg)', sexCd: 'F', neuterYn: 'U', noticeEdt: '20261206', specialMark: '목줄 착용' },
    { desertionNo: 'S009', shelter: 'D', kindCd: '[개] 시바', age: '2020(년생)', weight: '9(Kg)', sexCd: 'M', neuterYn: 'Y', noticeEdt: '20261209', specialMark: '활발함. 혼자 있으면 짖음' },
    { desertionNo: 'S010', shelter: 'C', kindCd: '[고양이] 코리안숏헤어', age: '2024(년생)', weight: '3.9(Kg)', sexCd: 'F', neuterYn: 'N', noticeEdt: '20261204', specialMark: '장난이 많고 활발함', shelterTags: ['사람 좋아함', '고양이와 잘 지냄'] },
    { desertionNo: 'S011', shelter: 'A', kindCd: '[개] 말티즈', age: '2017(년생)', weight: '3.2(Kg)', sexCd: 'F', neuterYn: 'Y', noticeEdt: '20261207', specialMark: '차분하고 아이를 좋아함' },
    { desertionNo: 'S012', shelter: 'B', kindCd: '[개] 믹스견', age: '2024(년생)', weight: '22(Kg)', sexCd: 'M', neuterYn: 'N', noticeEdt: '20261211', specialMark: '' }
].map(function (a, i) {
    var s = SAMPLE_SHELTERS[a.shelter];
    // 공고 원문 칸에 보일 나머지 항목도 API와 같은 이름으로 채운다 (모두 샘플 값)
    return Object.assign({
        kindFullNm: a.kindCd,
        popfile1: '',
        noticeNo: '샘플-2026-' + (101 + i),
        noticeSdt: '20261121',
        happenDt: '20261120',
        happenPlace: '(샘플) 발견 장소',
        colorCd: '(샘플)',
        orgNm: '(샘플) 관할 지자체'
    }, a, s);
});
