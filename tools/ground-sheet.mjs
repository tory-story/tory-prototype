// 기 구간의 배경 그림 위에 충돌 선을 겹쳐 찍고, 그려진 땅의 윗변이 그림의 땅 윗변에서 벗어난 차이를 잰다(PLAN 10절 묶음 자).
//
//   npm run ground                       모든 그림
//   npm run ground -- gi-village-2       파일 이름으로 고른 그림만
//   npm run ground -- --slope            걷기 프레임을 비탈에 붙이는 두 방법(돌리기, 비틀기)을 나란히 찍는다(motion-sheets/ground-slope.png)
//   npm run ground -- --zoom -2400 600 -1400 1050   피그마 좌표의 네모 하나를 겹친 그림 모두와 눈금으로 크게 찍는다(숫자는 재지 않는다)
//
// 그림은 motion-sheets/ground-<이름>.png, 숫자는 motion-sheets/ground.txt에 쓴다. 이 폴더는 저장소에 넣지 않는다.
// npm run sheet처럼 이 컴퓨터의 Edge나 Chrome을 창 없이 띄운다. 숫자는 페이지가 그림 픽셀을 읽어 낸 것을 DevTools 프로토콜로 받는다.
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'motion-sheets');
const only = process.argv.slice(2);

const BROWSERS = [
  process.env.SHEET_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const browser = BROWSERS.find((path) => path && existsSync(path));
if (!browser) {
  console.log('Edge나 Chrome을 찾지 못했다. SHEET_BROWSER에 브라우저 실행 파일의 경로를 넣으면 된다.');
  process.exit(1);
}

const server = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const tool = await server.ssrLoadModule('/tools/groundSheet.ts');
// --zoom 왼쪽 위 오른쪽 아래(피그마 px): 그 자리만 크게 찍는다
const zoom = only[0] === '--zoom' ? only.slice(1, 5).map(Number) : null;
const slope = only[0] === '--slope';
const sheets = slope
  ? [tool.makeSlopeSheet(root, outDir)]
  : zoom
    ? [tool.makeZoomSheet(root, outDir, { left: zoom[0], top: zoom[1], right: zoom[2], bottom: zoom[3] })]
    : tool.makeGroundSheets(root, outDir, only);

// 브라우저를 창 없이 한 번 띄우고 DevTools 프로토콜로 그림마다 페이지를 열어, 페이지가 잰 숫자를 읽고 화면을 찍는다.
// --dump-dom은 Edge가 띄운 프로세스가 먼저 끝나 출력을 받지 못했다(2026-12-04). 같은 브라우저가 열려 있어도 일을 넘기지 않게 임시 프로필을 쓴다.
const port = 9339;
const profile = resolve(tmpdir(), 'tory-ground-sheet-profile');
const child = spawn(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], {
  stdio: 'ignore',
});
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let target = null;
for (let i = 0; i < 100 && !target; i += 1) {
  await wait(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = list.find((t) => t.type === 'page');
  } catch {
    // 아직 뜨지 않았다
  }
}
if (!target) {
  child.kill();
  await server.close();
  console.log('브라우저의 DevTools 포트에 붙지 못했다.');
  process.exit(1);
}
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done) => socket.addEventListener('open', done, { once: true }));
let nextId = 1;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});
const send = (method, params = {}) =>
  new Promise((done) => {
    const id = nextId++;
    pending.set(id, done);
    socket.send(JSON.stringify({ id, method, params }));
  });

const texts = [];
for (const sheet of sheets) {
  await send('Emulation.setDeviceMetricsOverride', { width: sheet.width, height: sheet.height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(sheet.file).href });
  let out = '';
  for (let i = 0; i < 150 && !out; i += 1) {
    await wait(200);
    const reply = await send('Runtime.evaluate', { expression: "document.getElementById('out')?.textContent ?? ''", returnByValue: true });
    out = reply.result?.result?.value ?? '';
  }
  if (!zoom && !slope) texts.push(out ? tool.report(sheet.name, JSON.parse(out), tool.figmaScale(root, sheet.name)) : `## ${sheet.name}
30초 안에 페이지에서 숫자를 받지 못했다`);
  // 점마다 찾은 땅 윗변(피그마 px). 땅 선을 고칠 때 이 점을 보고 꼭짓점을 고른다.
  if (out && !zoom && !slope) writeFileSync(sheet.file.replace(/\.html$/, '.json'), JSON.stringify(tool.edgePoints(root, sheet.name, JSON.parse(out))));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result?.data) writeFileSync(sheet.file.replace(/\.html$/, '.png'), Buffer.from(shot.result.data, 'base64'));
}
socket.close();
child.kill();
await server.close();

const text = texts.join('\n\n') + '\n';
writeFileSync(resolve(outDir, 'ground.txt'), text);
console.log(text);
console.log(`그림 ${sheets.length}장을 motion-sheets/ground-*.png로, 숫자를 motion-sheets/ground.txt로 만들었다.`);
process.exit(0);
