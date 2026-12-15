// 사람처럼 늦고 틀리는 플레이어로 처음부터 엔딩까지 여러 판을 하고, 한 판에 회귀를 몇 번 하는지 센다(새 계획 6.5).
//
//   npm run balance                              기본 200판
//   npm run balance -- --games 400               판 수를 바꾼다
//   npm run balance -- --set foe1.maxHealth=110  설정값을 바꿔서 잰다(여러 번 쓸 수 있다)
//   npm run balance -- --ease 1,0.8,0.6,0.5      회귀한 횟수마다 상대의 피해에 곱할 값(게임에는 아직 없는 규칙이다)
//   npm run balance -- --skill 0.4,1.6           사람들의 실력 폭을 바꾼다(기본 0,1.3. 봇이 사람보다 서툴거나 잘할 때를 대비한 확인)
//
// 실력을 게임을 거의 하지 않는 사람(0)부터 아주 잘하는 사람(1.3)까지 고르게 나눠 판마다 다른 사람으로 한다. 봇의 실수는 tests/humanPlayer.ts에 있고,
// 사람의 기록으로 고치기 전까지 어림이다.
import { fork } from 'node:child_process';
import { constants, cpus, setPriority } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (process.env.BALANCE_WORKER) {
  // 프로세서를 거의 다 쓰므로 남는 것만 쓴다. 그러지 않으면 같은 때에 도는 다른 테스트가 시간 초과로 실패한다(known-issues 138번)
  setPriority(constants.priority.PRIORITY_LOW);
  const server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const { initPhysics } = await server.ssrLoadModule('/src/physics/world.ts');
  await initPhysics();
  const { playOne } = await server.ssrLoadModule('/tests/balanceRun.ts');
  process.on('message', ({ skill, seed, values, ease }) => {
    process.send(playOne(skill, seed, values, ease));
  });
  process.send('ready');
} else {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const at = args.indexOf(name);
    return at >= 0 ? Number(args[at + 1]) : fallback;
  };
  const games = option('--games', 200);
  const [low, high] = args.includes('--skill') ? args[args.indexOf('--skill') + 1].split(',').map(Number) : [0, 1.3];
  const values = {};
  args.forEach((each, i) => {
    if (each !== '--set') return;
    const [path, value] = args[i + 1].split('=');
    values[path] = value === 'true' ? true : value === 'false' ? false : Number(value);
  });
  const ease = args.includes('--ease') ? args[args.indexOf('--ease') + 1].split(',').map(Number) : [];
  const jobs = Array.from({ length: games }, (_, i) => ({ skill: low + ((high - low) * (i + 0.5)) / games, seed: i + 1, values, ease }));
  const results = [];
  const started = Date.now();
  await new Promise((done, fail) => {
    const workers = Array.from({ length: Math.min(games, Math.max(1, cpus().length - 3)) }, () => {
      const child = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, BALANCE_WORKER: '1' } });
      const next = () => {
        const job = jobs.shift();
        if (job) child.send(job);
        else child.kill();
      };
      child.on('message', (message) => {
        if (message !== 'ready') results.push(message);
        if (results.length === games) {
          for (const each of workers) each.kill();
          done();
        } else next();
      });
      child.on('exit', (code) => code && fail(new Error(`일꾼이 코드 ${code}로 끝났다`)));
      return child;
    });
  });
  report(results, (Date.now() - started) / 1000, low, high);
}

function report(results, took, lowest, highest) {
  const played = results.filter(({ end }) => end !== 'stuck');
  const share = (list, of = played.length) => `${((100 * list.length) / Math.max(of, 1)).toFixed(0)}%`;
  const line = (...parts) => console.log(parts.join(' '));
  line(`${results.length}판, ${took.toFixed(0)}초. 봇이 길을 잃은 ${results.length - played.length}판은 셈에서 뺐다`);
  line('회귀 횟수:', [0, 1, 2, 3].map((n) => `${n}번 ${share(played.filter(({ rewinds }) => rewinds === n))}`).join(', '), `(평균 ${mean(played.map(({ rewinds }) => rewinds)).toFixed(2)}번)`);
  line('끝:', `이긴 쪽 엔딩 ${share(played.filter(({ end }) => end === 'won'))},`, `진 쪽 엔딩 ${share(played.filter(({ end }) => end === 'lost'))},`, `도중에 탈락 ${share(played.filter(({ end }) => end === 'over'))}`, `(불빛이 없어서 ${share(played.filter(({ short }) => short === 'lights'))}, 게이지가 덜 차서 ${share(played.filter(({ short }) => short === 'gauge'))})`);
  const finished = played.filter(({ end }) => end !== 'over');
  line('엔딩을 본 판의 회귀 횟수:', [0, 1, 2, 3].map((n) => `${n}번 ${share(finished.filter(({ rewinds }) => rewinds === n), finished.length)}`).join(', '));
  const third = (highest - lowest) / 3;
  const groups = ['서툰 사람', '보통 사람', '잘하는 사람'].map((name, i) => [name, lowest + i * third, lowest + (i + 1) * third + 1e-9]);
  for (const [name, low, high] of groups) {
    const group = played.filter(({ skill }) => skill >= low && skill < high);
    line(`  ${name}:`, [0, 1, 2, 3].map((n) => `${n}번 ${share(group.filter(({ rewinds }) => rewinds === n), group.length)}`).join(', '), `| 탈락 ${share(group.filter(({ end }) => end === 'over'), group.length)}, 진 쪽 ${share(group.filter(({ end }) => end === 'lost'), group.length)}`);
  }
  const count = (list) => Object.entries(list.reduce((sum, each) => ({ ...sum, [each]: (sum[each] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  line('회귀한 자리(한 판에):', count(played.flatMap(({ places }) => places)).map(([name, n]) => `${name} ${(n / played.length).toFixed(2)}`).join(', '));
  line('탈락한 자리:', count(played.flatMap(({ overAt }) => (overAt ? [overAt] : []))).map(([name, n]) => `${name} ${share(Array(n))}`).join(', ') || '없음');
  for (const [id, name] of [['scene-8-duel', '첫 전투'], ['scene-10-boss', '보스전']]) {
    const fights = played.flatMap((game) => game.fights.filter((fight) => fight.id === id).map((fight, i) => ({ ...fight, i, skill: game.skill })));
    const first = fights.filter(({ i }) => i === 0);
    line(`${name}: 처음에 이김 ${share(first.filter(({ won }) => won), first.length)}, 다시 해서 이김 ${share(fights.filter(({ i, won }) => i > 0 && won), fights.filter(({ i }) => i > 0).length)}, 한 번에 ${mean(fights.map(({ seconds }) => seconds)).toFixed(0)}초, 이겼을 때 남은 체력 ${mean(fights.filter(({ won }) => won).map(({ health }) => health)).toFixed(0)}`);
    line(`  처음에 이기는 비율:`, groups.map(([who, low, high]) => {
      const mine = first.filter(({ skill }) => skill >= low && skill < high);
      return `${who} ${share(mine.filter(({ won }) => won), mine.length)}`;
    }).join(', '));
  }
  line(`걸린 시간(대사와 둘러보기 빼고) 가운데 값 ${(median(finished.map(({ seconds }) => seconds)) / 60).toFixed(1)}분`);
  const lost = count(results.filter(({ end }) => end === 'stuck').map(({ why }) => (why ?? '').replace(/ \(.*/, '')));
  if (lost.length > 0) line('봇이 길을 잃은 까닭:', lost.map(([why, n]) => `${why} ${n}`).join(', '));
}

function mean(list) {
  return list.reduce((sum, each) => sum + each, 0) / Math.max(list.length, 1);
}

function median(list) {
  return [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
}
