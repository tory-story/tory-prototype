// 코드로 그린 길의 물건(덫 식물, 바위, 경비 몬스터, 장치)과 그림 파일로 그리는 물건(art 장, src/art/propPictures.ts)을
// 배경 그림 위에 찍어 motion-sheets/에 만든다 (known-issues 91번).
//
//   npm run props                모든 장
//   npm run props -- plant rock  이름으로 고른 장만 (이름은 tools/propSheet.ts의 SHEETS)
//
// 그림은 motion-sheets/props-<이름>.png에 쓴다. 이 폴더는 저장소에 넣지 않는다.
// PNG는 이 컴퓨터의 Chrome을 창 없이 임시 프로필로 띄워 찍고, 찍은 뒤 프로필을 지운다(known-issues 7번). 없으면 HTML만 남긴다.
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'motion-sheets');
const only = process.argv.slice(2);

const BROWSERS = [
  process.env.SHEET_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const server = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
let sheets;
try {
  const tool = await server.ssrLoadModule('/tools/propSheet.ts');
  sheets = await tool.makeSheets(outDir, only);
} finally {
  await server.close();
}

const browser = BROWSERS.find((path) => path && existsSync(path));
const late = [];
for (const sheet of sheets) {
  if (!browser) continue;
  const png = sheet.file.replace(/\.html$/, '.png');
  const profile = resolve(tmpdir(), `tory-prop-sheet-profile-${sheet.name}`);
  rmSync(png, { force: true });
  spawnSync(
    browser,
    ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', `--user-data-dir=${profile}`, `--screenshot=${png}`, `--window-size=${sheet.width},${sheet.height}`, pathToFileURL(sheet.file).href],
    { stdio: 'ignore' },
  );
  const until = Date.now() + 30000;
  let size = -1;
  while (Date.now() < until) {
    await new Promise((done) => setTimeout(done, 300));
    const now = existsSync(png) ? statSync(png).size : -1;
    if (now > 0 && now === size) break;
    size = now;
  }
  if (!existsSync(png)) late.push(sheet.name);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const names = sheets.map((sheet) => sheet.name).join(', ');
console.log(browser ? `그림 ${sheets.length - late.length}장을 motion-sheets/에 만들었다: ${names}` : `Chrome을 찾지 못해 HTML만 motion-sheets/에 만들었다: ${names}`);
if (late.length > 0) console.log(`30초 안에 PNG가 생기지 않았다: ${late.join(', ')}. HTML을 브라우저로 열어 보면 된다.`);
process.exit(0);
