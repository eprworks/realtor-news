// 네이버 뉴스 → news.json (공인중개사가 볼 부동산 뉴스·중개업계 뉴스)
// 네이버 키(scripts/naver.mjs)가 없으면 구글 뉴스에서 가져와요. 실행: node scripts/news.mjs
// 뉴스가 하나도 오지 않으면 기존 news.json을 그대로 두고 조용히 끝나요.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { hasNaver, isNaver, searchNaver, expand } from './naver.mjs';
import { regionsOf, REGION_QUERIES } from './regions.mjs';   // 지역 이름·지역별 검색어

const RSS = process.env.NEWS_RSS_URL || 'https://news.google.com/rss/search';
const OUT = new URL('../news.json', import.meta.url);

// ── 탭 0: 부동산 정책·시장 / 탭 1: 중개업계 ──
const QUERIES = [
  // 정책·시장
  '부동산 대책', '부동산 정책', '주택 공급 대책', '주택담보대출 규제', '아파트값', '집값 전망',
  '전셋값', '토지거래허가구역', '국토교통부 주택', '부동산 세제', '청약 제도', '재건축 규제',
  // 중개업계
  '공인중개사', '중개사무소', '중개보수', '중개수수료', '공인중개사협회', '공인중개사법',
  '공인중개사 시험', '전세사기 중개사', '부동산 중개', '중개업소', '프롭테크 중개',
  // 지역별
  ...REGION_QUERIES,
];
// 기사 제목으로 탭을 정해요
// '중개'만 있는 기사(배달앱·증권 중개 등)는 부동산 낱말이 같이 있을 때만 중개업계로 봐요
const BROKER_STRONG = /공인중개|중개사|중개업|중개보수|중개법인|법정단체|프롭테크|허위매물|부동산\s?(플랫폼|광고)/;
const isBroker = t => BROKER_STRONG.test(t) || (/중개/.test(t) && /부동산|주택|매물|전세(?!계)|월세|임대|아파트|빌라|오피스텔/.test(t));
const MARKET = /부동산|아파트|주택|집값|전세(?!계)|월세|매매|분양|청약|재건축|재개발|대출|DSR|LTV|토지거래|입주|임대주택|주택공급|종부세|양도세|취득세|보유세|재산세|공시가|부동산원|국토부|국토교통부|LH|정비사업/;
// 뉴스가 아닌 곳(블로그 등)과 광고성 기사는 빼요
const NOT_NEWS = /브런치|Naver Blog|프리미엄콘텐츠|^Daum$|블로그|티스토리|YouTube|유튜브|카페|네이버\s?밴드|Vietnam/i;
const SKIP_TITLE = /\[?(포토|사진|부고|인사|동정|말말말)\]|모집\s?공고|합격자 발표 명단/;
// 지회 성금·봉사·송년회 같은 미담 기사는 빼요 (중개 실무와 거리가 멀어서)
const SKIP_CHARITY = /성금|기탁|후원|나눔|봉사|송년|연탄|이웃돕기|이웃사랑|생필품|온정|김장|모금|밥상|온기|감사패/;
// 지역 이름으로 찾으면 섞여 오는 아파트 화재·사건 기사는 빼요
const SKIP_ACCIDENT = /화재|불길|방화|숨져|숨진|사망|흉기|살해|살인|투신|추락사|음주운전|정전/;
const KEEP_DAYS = 30;            // 이보다 오래된 기사는 빼요
const KEEP_MAX = [140, 100];     // 지역이 없는 전국 기사: 탭별로 남기는 최대 수 (정책·시장, 중개업계)
const KEEP_REGION = [30, 15];    // 지역 기사: 시·도마다 탭별로 남기는 최대 수
const KEEP_SEOUL = [60, 30];     // 서울은 기사가 많아서 더 남겨요

const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ''; };
const norm = t => t.replace(/[^가-힣a-zA-Z0-9]/g, '').slice(0, 24);
// 같은 소식을 여러 언론사가 쓴 기사 묶기
const gramCache = new Map();
const grams = t => { if (!gramCache.has(t)) gramCache.set(t, makeGrams(t)); return gramCache.get(t); };
const makeGrams = t => { const s = t.replace(/\[[^\]]*\]/g, '').replace(/[^가-힣a-zA-Z0-9]/g, ''); const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
const quoted = t => (t.match(/['‘"“]([^'’"”]{4,})['’"”]/g) || []).map(q => q.slice(1, -1).replace(/\s/g, ''));
function sameStory(a, b) {
  if (Math.abs(Date.parse(a.p) - Date.parse(b.p)) > 3 * 864e5) return false;
  // 제목이 비슷해도 서로 다른 지역 소식이면 따로 보여 줘요
  const apart = (x, y) => x.length && y.length && !x.some(v => y.includes(v));
  if (apart(a.r, b.r) || apart(a.g, b.g)) return false;
  const qa = quoted(a.t), qb = quoted(b.t);
  if (qa.some(q => qb.includes(q))) return true;
  const ga = grams(a.t), gb = grams(b.t); let n = 0;
  for (const v of ga) if (gb.has(v)) n++;
  return n / Math.max(1, Math.min(ga.size, gb.size)) >= 0.5;
}
// 기사 번호: 골라 담은 기사 주소(?pick=)에 써요. index.html의 idOf와 같은 계산이에요
const idOf = u => { let h = 0x811c9dc5; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
// 겹치는 기사는 하나만 남기고, 같이 보도한 언론사(m)와 예전에 보여 준 기사 번호(k)를 적어 둬요
function merge(keep, x) {
  const m = new Set([...(keep.m || []), x.s, ...(x.m || [])]); m.delete(keep.s); m.delete('');
  if (m.size) keep.m = [...m];
  const k = new Set([...(keep.k || []), ...(x.k || []), ...(x.old ? [idOf(x.u)] : [])]); k.delete(idOf(keep.u));
  if (k.size) keep.k = [...k];
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function search(q) {
  const qs = new URLSearchParams({ q: `${q} when:7d`, hl: 'ko', gl: 'KR', ceid: 'KR:ko' });
  for (let t = 1; t <= 3; t++) {
    try {
      const r = await fetch(`${RSS}?${qs}`, { headers: { 'User-Agent': 'Mozilla/5.0 (news-bot)' } });
      const xml = await r.text();
      if (r.ok && xml.includes('<rss')) return xml.split('<item>').slice(1);
      throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (t === 3) { console.log(`::warning::'${q}' 검색 실패: ${e.message}`); return null; }
      await sleep(2000 * t);
    }
  }
}

let old = [], oldSrc = '';
if (existsSync(OUT)) { try { const o = JSON.parse(readFileSync(OUT, 'utf8')); old = o.items || []; oldSrc = o.src || ''; } catch {} }

const found = [];
let ok = 0;
function add(t, u, s, p) {
  if (!t || !/^https?:\/\//.test(u) || isNaN(p) || NOT_NEWS.test(s) || SKIP_TITLE.test(t) || SKIP_CHARITY.test(t)) return;
  const c = isBroker(t) ? 1 : MARKET.test(t) ? 0 : -1;
  if (c >= 0) found.push({ t, u, s, p: p.toISOString(), c });
}

let naver = hasNaver;
if (naver) {
  try {
    const national = QUERIES.length - REGION_QUERIES.length;
    for (const [i, q0] of QUERIES.entries()) for (const q of expand(q0)) {
      const items = await searchNaver(q, i < national ? 3 : 1);   // 전국 검색어는 기사가 많아서 300건까지 봐요
      if (items) ok++;
      for (const x of items || []) add(decode(decode(x.t)), x.u, x.s, new Date(x.p));
      await sleep(120);
    }
  } catch (e) { console.log(`::error::네이버 뉴스 오류: ${e.message} (키가 맞는지, 하루 한도를 넘지 않았는지 확인해 주세요)`); }
  if (!found.length) {
    if (oldSrc === 'naver') { console.log('::warning::네이버 뉴스를 받지 못해서 기존 news.json을 그대로 둡니다.'); process.exit(0); }
    naver = false; ok = 0;
  }
}
if (!naver) for (const q of QUERIES) {
  const items = await search(q);
  if (items) ok++;
  for (const it of items || []) {
    const s = tag(it, 'source');
    let t = tag(it, 'title');
    if (s && t.endsWith(' - ' + s)) t = t.slice(0, -(s.length + 3)).trim();
    const u = tag(it, 'link');
    const p = new Date(tag(it, 'pubDate'));
    add(t, u, s, p);
  }
  await sleep(800);
}

if (ok === 0) { console.log('::warning::뉴스를 하나도 받지 못해서 기존 news.json을 그대로 둡니다.'); process.exit(0); }

const since = Date.now() - KEEP_DAYS * 864e5;
const seenU = new Map(), seenT = new Map(), items = [], cnt = [0, 0], cntR = {};
const all = [...found, ...old.map(x => ({ ...x, old: true }))].map(x => ({ ...x, c: isBroker(x.t) ? 1 : 0, ...regionsOf(x.t) }))
  .filter(x => !SKIP_CHARITY.test(x.t) && (x.c || (MARKET.test(x.t) && !SKIP_ACCIDENT.test(x.t))) && !NOT_NEWS.test(x.s))
  // 네이버에서 받을 때는 네이버 기사를 먼저 남기고, 예전 구글 기사는 겹치는 소식의 언론사 수에만 써요
  .sort((a, b) => (naver ? isNaver(b.u) - isNaver(a.u) : 0) || b.p.localeCompare(a.p));
let google = false;
for (const x of all) {
  if (naver && !isNaver(x.u)) google = true;
  if (Date.parse(x.p) < since || Date.parse(x.p) > Date.now() + 36e5) continue;
  const nt = norm(x.t);
  const same = seenU.get(x.u) || seenT.get(nt) || items.find(k => sameStory(k, x));
  if (same) { merge(same, x); continue; }
  if (google) continue;
  seenU.set(x.u, x); seenT.set(nt, x);
  if (x.r.length) {
    const has = n => (cntR[n] ||= [0, 0]);
    if (x.r.every(n => has(n)[x.c] >= (n === '서울' ? KEEP_SEOUL : KEEP_REGION)[x.c])) continue;
    for (const n of x.r) has(n)[x.c]++;
  } else {
    if (cnt[x.c] >= KEEP_MAX[x.c]) continue;
    cnt[x.c]++;
  }
  items.push(x);
}

writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), src: naver ? 'naver' : 'google', items: items.map(({ old, ...x }) => x) }));
console.log(`${naver ? '네이버' : '구글'} 뉴스 ${items.length}건 저장 (전국: 정책·시장 ${cnt[0]}, 중개업계 ${cnt[1]} / 이번에 찾은 기사 ${found.length}건)`);
console.log('지역별 [정책·시장, 중개업계]', JSON.stringify(cntR));
