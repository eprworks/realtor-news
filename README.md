# 중개사 뉴스

공인중개사가 볼 부동산 정책·시장 뉴스와 중개업계 뉴스를 네이버 뉴스(키가 없으면 구글 뉴스)에서 하루 두 번(오전·오후 6시경) 모아 보여 주는 페이지예요.

- 주소: https://eprworks.github.io/realtor-news/
- 네이버 키: 저장소 Settings → Secrets and variables → Actions 에 NAVER_CLIENT_ID, NAVER_CLIENT_SECRET (NAVER API HUB에서 발급)
- 검색어·분류: scripts/news.mjs 위쪽
- 지역 이름·지역별 검색어: scripts/regions.mjs (확인: node --test scripts/regions.test.mjs)
- 지역으로 바로 열기: 주소 끝에 `?region=gyeonggi` 또는 `?region=gyeonggi&city=화성시`
- 핵심 소식: 비슷한 기사를 쓴 언론사 수(news.json의 m)로 골라요. 빼는 낱말은 index.html의 PROMO
- 고객에게 보내기: 기사 앞 체크박스로 고르고 문구 만들기 → 받은 사람은 share.html(`?pick=`)에서 담은 기사만 봐요. 카톡 미리보기는 scripts/share-page.mjs, og-share.png
