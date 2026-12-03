// 움직임을 프레임마다 그린 그림과 움직인 폭을 잰 숫자를 motion-sheets/에 만든다 (known-issues 34번).
//
//   npm run sheet                  모든 입력 열
//   npm run sheet -- walk jump     이름으로 고른 입력 열만 (이름은 tools/motionSheet.ts의 STRIPS)
//   SHEET_PX=600 SHEET_COLS=3      칸의 가로 크기(px)와 한 줄의 칸 수. 기본은 450과 4다.
//
// 그림은 motion-sheets/<이름>.png, 숫자는 motion-sheets/numbers.txt에 쓴다. 이 폴더는 저장소에 넣지 않는다.
// PNG는 이 컴퓨터의 Edge나 Chrome을 창 없이 띄워 찍는다. 둘 다 없으면 HTML만 남기고 그렇게 알린다.
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'motion-sheets');
const only = process.argv.slice(2);
const px = Number(process.env.SHEET_PX ?? 450);
const cols = Number(process.env.SHEET_COLS ?? 4);

const BROWSERS = [
  process.env.SHEET_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

// 타입스크립트 원본을 Vite로 읽어 Node에서 돌린다. 테스트(Vitest)가 원본을 읽는 방식과 같다.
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
  const tool = await server.ssrLoadModule('/tools/motionSheet.ts');
  sheets = await tool.makeSheets(outDir, only, px, cols);
  writeFileSync(resolve(outDir, 'numbers.txt'), await tool.measure());
} finally {
  await server.close();
}

const browser = BROWSERS.find((path) => path && existsSync(path));
// 같은 브라우저가 이미 열려 있으면 기본 프로필로 띄운 프로세스는 열린 창에 일을 넘기고 곧바로 끝나 그림이 생기지 않았다(2026-12-03).
// 그래서 그림마다 임시 프로필을 따로 써서 띄운다. Edge는 띄운 프로세스가 먼저 끝나고 그림은 뒤에 남은 프로세스가 쓰므로,
// 그림 파일이 생기고 크기가 멈출 때까지 기다린 뒤 다음 그림으로 넘어간다.
const profile = resolve(tmpdir(), 'tory-motion-sheet-profile');
const late = [];
for (const sheet of sheets) {
  if (!browser) continue;
  const png = sheet.file.replace(/\.html$/, '.png');
  rmSync(png, { force: true });
  spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${profile}-${sheet.name}`, `--screenshot=${png}`, `--window-size=${sheet.width},${sheet.height}`, pathToFileURL(sheet.file).href], {
    stdio: 'ignore',
  });
  const until = Date.now() + 30000;
  let size = -1;
  while (Date.now() < until) {
    await new Promise((done) => setTimeout(done, 300));
    const now = existsSync(png) ? statSync(png).size : -1;
    if (now > 0 && now === size) break;
    size = now;
  }
  if (!existsSync(png)) late.push(sheet.name);
}
const names = sheets.map((sheet) => sheet.name).join(', ');
console.log(browser ? `그림 ${sheets.length - late.length}장을 motion-sheets/에 만들었다: ${names}` : `브라우저를 찾지 못해 HTML만 motion-sheets/에 만들었다: ${names}`);
if (late.length > 0) console.log(`30초 안에 PNG가 생기지 않았다: ${late.join(', ')}. HTML을 브라우저로 열어 보면 된다.`);
console.log('숫자는 motion-sheets/numbers.txt에 있다.');
process.exit(0);
