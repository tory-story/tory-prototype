// 핵심 자세를 그려 보는 판(tools/poseBoard.ts)을 만든다. 자세 값은 JSON 파일로 받는다.
//
//   node tools/pose-board.mjs <자세.json> <내보낼 폴더>
//
// JSON은 [{ name, title, keys: [{ label, note, dx, dy, pitch, arch, head, flip, root, curl, mark }] }] 꼴이다.
// PNG는 이 컴퓨터의 Edge나 Chrome을 창 없이 띄워 찍는다(tools/motion-sheet.mjs와 같다).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [input, out] = process.argv.slice(2);
const boards = JSON.parse(readFileSync(resolve(input), 'utf8'));
const outDir = resolve(out ?? 'motion-sheets');
const px = Number(process.env.SHEET_PX ?? 330);
const cols = Number(process.env.SHEET_COLS ?? 6);

const BROWSERS = [
  process.env.SHEET_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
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
  const tool = await server.ssrLoadModule('/tools/poseBoard.ts');
  sheets = tool.makeBoards(outDir, boards, px, cols);
} finally {
  await server.close();
}
const browser = BROWSERS.find((path) => path && existsSync(path));
for (const sheet of sheets) {
  if (!browser) continue;
  spawnSync(browser, ['--headless', '--disable-gpu', '--hide-scrollbars', `--screenshot=${sheet.file.replace(/\.html$/, '.png')}`, `--window-size=${sheet.width},${sheet.height}`, pathToFileURL(sheet.file).href], { stdio: 'ignore' });
}
console.log(sheets.map((sheet) => sheet.file.replace(/\.html$/, '.png')).join('\n'));
process.exit(0);
