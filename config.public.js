// 웹 배포용 설정: 공공데이터·카카오 키만 넣는다. Gemini 키는 넣지 않는다(로컬 config.js에만).
window.CONFIG = {
    // 공공데이터포털 일반 인증키(Decoding). 활용신청한 공공데이터 API 전부에 이 키 하나를 같이 쓴다.
    serviceKey: '09f1ef7dd30d84dbcbf74d0035eff65bb04ba525718afac57e78834988bdcc59',

    // 공공데이터 API마다 주소(End Point + 기능 이름)만 다르다. 활용신청 화면의 End Point를 넣는다.
    apis: {
        animals: 'https://apis.data.go.kr/1543061/abandonmentPublicService_v2/abandonmentPublic_v2', // 구조동물 조회 (카드)
        shelters: 'https://apis.data.go.kr/1543061/animalShelterSrvc_v2/shelterInfo_v2',    // 동물보호센터 정보 (보호소 좌표 → 거리 매칭)
        agencies: 'https://apis.data.go.kr/1543061/recordAgencySrvc_v2/recordAgency_v2',    // 반려동물 등록대행업체 정보 (입양 후 동물등록 안내)
        petPlaces: 'https://api.odcloud.kr/api/15111389/v1/uddi:41944402-8249-4e45-9e9d-a52d0a7db1cc'    // 반려동물 동반 가능 문화시설 (동물병원 포함, 입양 후 안내)
    },

    // 카카오 개발자 콘솔의 JavaScript 키. 플랫폼 > Web에 http://localhost:5500 같은 사이트 주소를 등록해야 지도가 뜬다.
    // index.html을 더블클릭(file://)으로 열면 지도는 뜨지 않으니 로컬 서버로 연다.
    kakaoKey: 'b69006b29efa72f7ae324e24ea680ba7',

    // Google AI Studio의 Gemini API 키 (AI 자기소개 단계에서 사용). 브라우저에 그대로 보이니 로컬 시연용으로만 쓴다.
    geminiKey: '',

    // AI 자기소개 중계 서버 (Cloudflare Workers, 코드는 worker/). Gemini 키는 서버에만 있다
    aiProxy: 'https://adoption-dating-ai.eunbin1332.workers.dev',

    // 회원·입양 관심·커뮤니티·만족도 서버 (Cloudflare Workers + D1, 코드는 worker/api.js)
    apiUrl: 'https://adoption-dating-api.eunbin1332.workers.dev'
};
