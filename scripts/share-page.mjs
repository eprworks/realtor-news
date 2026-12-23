// index.html → share.html (고객에게 보내는 '기사 보기' 화면)
// 화면은 똑같고, 카톡 미리보기(OG)에 나오는 제목과 이미지만 달라요. 배포할 때 자동으로 만들어요.
// 실행: node scripts/share-page.mjs <나올 파일>
import { readFileSync, writeFileSync } from 'node:fs';
const TITLE = '공인중개사가 보내는 오늘의 부동산 주요뉴스', DESC = '골라 담은 부동산 기사를 눌러서 확인해 보세요.';
const IMG = 'https://eprworks.github.io/realtor-news/og-share.png?v=20261223';
let h = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const swap = (re, to) => { if (!re.test(h)) throw new Error(`index.html에서 찾지 못했어요: ${re}`); h = h.replace(re, to); };
swap(/<title>.*?<\/title>/, `<title>${TITLE}</title>\n<meta name="robots" content="noindex">`);
swap(/(<meta name="description" content=")[^"]*/, `$1${DESC}`);
swap(/(property="og:title" content=")[^"]*/, `$1${TITLE}`);
swap(/(property="og:description" content=")[^"]*/, `$1${DESC}`);
swap(/(property="og:image" content=")[^"]*/, `$1${IMG}`);
swap(/(name="twitter:image" content=")[^"]*/, `$1${IMG}`);
swap(/<meta property="og:url"[^>]*>\n/, '');   // 남겨 두면 카톡이 담은 기사 대신 첫 화면을 열 수 있어요
writeFileSync(process.argv[2], h);
