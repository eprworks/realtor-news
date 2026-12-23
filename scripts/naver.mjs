// 네이버 뉴스 검색 (네이버 클라우드 NAVER API HUB)
// 문서: https://api.ncloud-docs.com/docs/naver-api-hub-search-news
// 키는 GitHub 저장소 Settings → Secrets and variables → Actions 에 넣어요: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET
const URL_ = process.env.NAVER_NEWS_URL || 'https://naverapihub.apigw.ntruss.com/search/v1/news';
const ID = (process.env.NAVER_CLIENT_ID || '').trim(), SECRET = (process.env.NAVER_CLIENT_SECRET || '').trim();
export const hasNaver = !!(ID && SECRET);
export const isNaver = u => /^https?:\/\/(?:[a-z]+\.)?news\.naver\.com\//.test(u);

// 응답에 언론사 이름이 없어서 기사 주소의 언론사 번호로 찾아요 (…/article/001/0012345678 → 001)
const PRESS = {
  '001': '연합뉴스', '002': '프레시안', '003': '뉴시스', '005': '국민일보', '008': '머니투데이', '009': '매일경제', '011': '서울경제',
  '014': '파이낸셜뉴스', '015': '한국경제', '016': '헤럴드경제', '018': '이데일리', '020': '동아일보', '021': '문화일보', '022': '세계일보',
  '023': '조선일보', '024': '매경이코노미', '025': '중앙일보', '028': '한겨레', '029': '디지털타임스', '030': '전자신문', '031': '아이뉴스24',
  '032': '경향신문', '033': '주간경향', '037': '주간동아', '047': '오마이뉴스', '050': '한경비즈니스', '052': 'YTN', '053': '주간조선',
  '055': 'SBS', '056': 'KBS', '057': 'MBN', '079': '노컷뉴스', '081': '서울신문', '082': '부산일보', '087': '강원일보', '088': '매일신문',
  '119': '데일리안', '123': '조세일보', '138': '디지털데일리', '214': 'MBC', '215': '한국경제TV', '243': '이코노미스트', '277': '아시아경제',
  '293': '블로터', '366': '조선비즈', '374': 'SBS Biz', '417': '머니S', '421': '뉴스1', '422': '연합뉴스TV', '437': 'JTBC', '448': 'TV조선',
  '449': '채널A', '469': '한국일보', '586': '시사저널', '629': '더팩트', '648': '비즈워치', '654': '강원도민일보', '655': 'CJB청주방송',
  '656': '대전일보', '657': '대구MBC', '658': '국제신문', '659': '전주MBC', '660': 'kbc광주방송', '661': 'JIBS', '662': '농민신문',
  '665': '더스쿠프', '666': '경기일보',
};
function pressOf(link, original) {
  const oid = (link.match(/\/article\/(\d{3})\//) || [])[1];
  if (PRESS[oid]) return PRESS[oid];
  try { return new globalThis.URL(original).hostname.replace(/^(www|news|m)\./, ''); } catch { return '네이버 뉴스'; }
}

// '경기도 (공인중개사 OR 중개업소)' → ['경기도 공인중개사', '경기도 중개업소']
export function expand(q) {
  const m = q.match(/\(([^)]*)\)/);
  return m ? m[1].split(' OR ').flatMap(w => expand(q.replace(m[0], w))) : [q];
}

// 검색어 하나의 최신 기사들. 실패하면 null
export async function searchNaver(q, pages = 1) {
  const out = [];
  for (let page = 0; page < pages; page++) {
    const qs = new URLSearchParams({ query: q, display: 100, start: page * 100 + 1, sort: 'date', format: 'json' });
    let items;
    for (let t = 1; t <= 3 && !items; t++) {
      try {
        const r = await fetch(`${URL_}?${qs}`, { headers: { 'X-NCP-APIGW-API-KEY-ID': ID, 'X-NCP-APIGW-API-KEY': SECRET } });
        // 키가 틀렸거나(401·403) 하루 한도를 넘으면(429) 다시 해도 같아요
        if ([401, 403, 429].includes(r.status)) { const e = new Error(`HTTP ${r.status}`); e.stop = true; throw e; }
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        items = (await r.json()).items || [];
      } catch (e) {
        if (e.stop) throw e;
        if (t === 3) { console.log(`::warning::네이버 '${q}' 검색 실패: ${e.message}`); return out.length ? out : null; }
        await new Promise(r => setTimeout(r, 1000 * t));
      }
    }
    // 네이버에 실리지 않은 기사는 언론사 주소로 와서 빼요 (광고가 많아서)
    for (const x of items) if (isNaver(x.link)) out.push({ t: x.title, u: x.link, s: pressOf(x.link, x.originallink), p: x.pubDate });
    if (items.length < 100) break;
  }
  return out;
}
