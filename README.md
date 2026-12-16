# 토리 프로토타입

꼬리 달린 도마뱀 토리를 키보드로 다루는 2D 횡스크롤 전투 어드벤처임. 팀 프로젝트의 게임 코드와 그림이 이 저장소에 있음.

게임 주소는 아래 하나이고 팀 모두가 같은 주소를 봄. PC 브라우저로 열면 됨.

https://tory-story.github.io/tory-prototype/

## 올린 것이 게임에 나오는 과정

브랜치는 `main` 하나만 씀. `main`에 올리면(push) GitHub가 빌드를 자동으로 돌리고, 통과하면 위 주소에 곧바로 배포함. 올린 뒤 1분쯤이면 주소에서 볼 수 있음. 빌드가 실패하면 배포되지 않고, 주소에는 이전 것이 그대로 남음. 전체 테스트는 배포와 따로 돌고 배포를 막지 않음. 맵과 그림이 계속 바뀌는 동안에는 맞추지 않아도 되고, 플레이테스트와 발표 전에 개발 담당이 한 번에 맞춤(2026-12-15).

성공했는지는 [Actions 탭](https://github.com/tory-story/tory-prototype/actions)에서 볼 수 있음. 초록 표시가 성공이고 빨간 표시가 실패임. 첫 화면과 게임 화면의 왼쪽 아래 구석에 `main 1ab05a3`처럼 빌드 번호가 작게 보임. 뒤의 일곱 글자가 내가 올린 커밋 번호의 앞 일곱 글자와 같으면 내가 올린 것이 배포된 것임. 브라우저가 예전 파일을 10분까지 기억하므로, 예전 번호가 보이면 Ctrl+Shift+R로 새로고침하면 됨.

이 저장소는 공개 저장소임. 올린 그림과 코드는 누구나 볼 수 있음. 팀 내부 문서(회의록, 기획서)와 피그마 주소는 올리지 않음.

올리는 순서와 여러 사람이 함께 작업할 때 지킬 것은 [CONTRIBUTING.md](CONTRIBUTING.md)에 있음.

## 폴더 지도

| 폴더 | 들어 있는 것 |
|---|---|
| [src/assets/](src/assets) | 그림과 소리 파일. 배경은 `backdrops/`, 타이틀 화면은 이름이 `title-`로 시작하는 그림 세 장, 토리의 움직임 프레임은 `tori/`, 보스(나루)는 `naru/`, 무기와 덤불 덫은 `weapons/`와 `traps/`, 효과음은 `sounds/` |
| [src/art/](src/art) | 코드로 그린 길의 물건과 경비 몬스터. 경비 몬스터는 그림이 올 때까지 쓰는 자리표시 그림임. `npm run props`로 배경 위에 찍어 볼 수 있음 |
| [src/rooms/](src/rooms) | 방과 맵 데이터. 배경 그림을 놓는 자리, 땅, 발판, 장면과 대화하는 인물, 결투장의 자리 |
| [src/config/](src/config) | 숫자와 설정값. 걷는 빠르기, 점프 높이, 공격 동작, 토리의 색 |
| [src/tori/](src/tori) | 토리의 몸, 자세, 꼬리 계산과 토리의 모양 |
| `src/sim/`, `src/state/`, `src/physics/` | 게임 규칙. 결투, 대화하는 인물, 저장 지점과 회귀, 부딪히는 판정 |
| [src/view/](src/view), [src/scenes/](src/scenes) | 화면에 그리기, 카메라, 화면 연출, 키 입력 읽기 |
| [src/ui/](src/ui) | 첫 화면, 화면 위의 글자와 단추, 튜닝 패널 |
| [tests/](tests) | 자동 테스트. `main`에 올릴 때마다 GitHub가 배포와 따로 돌림. 실패해도 배포를 막지 않음 |
| [tools/](tools) | 토리의 움직임을 프레임마다 그림으로 뽑는 도구(`npm run sheet`) |
| [docs/](docs) | 문서와 안내 그림 |
| `public/` | 예전 주소로 들어온 사람을 지금 주소로 넘기는 페이지 |

게임 주소에서 열리는 맵은 [src/rooms/giSection.ts](src/rooms/giSection.ts)의 방 5 하나임. [src/rooms/rooms.ts](src/rooms/rooms.ts)의 방 4는 12월 2일 체험판의 시험 방이고, 주소 끝에 `?debug=1`을 붙여야 숫자 키 4로 갈 수 있음. 예전 물리 엔진 시험 방 1~3은 2026-12-05에 지웠음.

게임은 계산하는 쪽과 그리는 쪽으로 나뉘어 있음. 계산하는 쪽(`src/tori/`, `src/sim/`, `src/state/`, `src/physics/`, `src/rooms/`, `src/config/`)이 토리의 자리, 보는 쪽, 공격이 맞았는지를 정하고, 그리는 쪽(`src/view/`, `src/scenes/`, `src/ui/`)이 그 값을 받아 화면에 그림. 그림과 연출을 바꾸는 일은 대부분 그리는 쪽과 `src/assets/`, `src/config/`에서 끝남.

## 하려는 일마다 넣거나 고칠 곳

| 하려는 일 | 넣거나 고칠 곳 |
|---|---|
| 토리의 움직임 프레임을 넣음 | [src/assets/tori/](src/assets/tori). 규격은 [docs/art-spec.md](docs/art-spec.md)의 "캐릭터 움직임 프레임" |
| 배경 그림을 넣거나 바꿈 | 그림은 [src/assets/backdrops/](src/assets/backdrops), 그림을 놓는 자리는 [src/rooms/giSection.ts](src/rooms/giSection.ts) |
| 타이틀 화면의 그림을 바꿈 | [src/assets/](src/assets)의 `title-bg.jpg`(배경), `title-logo.png`(로고), `title-press-to-start.png`(글자). 내보내는 방법은 [docs/art-spec.md](docs/art-spec.md)의 "타이틀 화면" |
| 타이틀 화면에서 로고와 글자의 자리, 글자가 깜빡이는 빠르기를 고침 | [src/config/title.ts](src/config/title.ts) |
| 맵의 땅과 발판을 고침 | [src/rooms/giSection.ts](src/rooms/giSection.ts) |
| 토리의 생김새와 색을 고침 | 모양은 [src/tori/drawing.ts](src/tori/drawing.ts), 굵기와 색은 [src/config/defaults.ts](src/config/defaults.ts)의 `look` |
| 프레임 그림의 크기, 발이 닿는 선, 1초에 넘기는 장 수를 고침 | [src/config/defaults.ts](src/config/defaults.ts)의 `frames` |
| 프레임 그림을 불러오고 놓는 방법을 바꿈 | [src/view/toriFrames.ts](src/view/toriFrames.ts), [src/view/toriView.ts](src/view/toriView.ts) |
| 걷는 빠르기와 점프 높이를 고침 | [src/config/defaults.ts](src/config/defaults.ts)의 `move`, `jump` |
| 꼬리 공격 동작을 고침 | [src/config/moves.ts](src/config/moves.ts) |
| 보스(나루)의 그림을 넣거나 바꿈 | 그림은 [src/assets/naru/](src/assets/naru), 불러오고 놓는 곳은 [src/view/naruArt.ts](src/view/naruArt.ts). 서 있는 모습 말고 나머지 자세는 [src/view/duelView.ts](src/view/duelView.ts)가 코드로 그림 |
| 경비 몬스터의 생김새를 바꿈 | 지금은 코드로 그린 자리표시 그림임. 모양은 [src/art/guard.ts](src/art/guard.ts), 화면에 놓는 곳은 [src/view/guardView.ts](src/view/guardView.ts) |
| 대화하는 인물의 생김새를 바꿈 | 지금은 역할마다 색을 달리한 자리표시 도형임. [src/view/roomView.ts](src/view/roomView.ts) |
| 화면 흔들림과 번쩍임 같은 연출을 고침 | [src/scenes/RoomScene.ts](src/scenes/RoomScene.ts)의 `playEvents()` |
| 카메라를 고침 | [src/view/camera.ts](src/view/camera.ts), [src/config/defaults.ts](src/config/defaults.ts)의 `camera` |
| 첫 화면, 화면 위의 글자와 단추를 고침 | [src/ui/](src/ui) |
| 남은 꼬리 길이마다의 능력표를 고침 | [src/config/abilities.json](src/config/abilities.json) |

숫자 대부분은 게임 화면에서 F2를 누르면 열리는 튜닝 패널에서 바꿔 볼 수 있음. 패널에서 바꾼 값은 내 화면에서만 바뀜. 패널의 "지금 설정으로 링크 복사"로 만든 주소를 보내면 다른 사람도 같은 값으로 볼 수 있고, 모두의 기본값으로 만들려면 `src/config/defaults.ts`의 기본값을 고쳐 올려야 함.

## 문서 지도

| 문서 | 내용 |
|---|---|
| [CONTRIBUTING.md](CONTRIBUTING.md) | 올리는 순서, 커밋 메시지, 같은 파일을 동시에 고치지 않는 방법, 올린 뒤 확인 |
| [docs/art-spec.md](docs/art-spec.md) | 그림 규격. 화면과 캐릭터의 크기, 캐릭터 움직임 프레임, 타이틀 화면의 그림 세 장, 배경과 맵을 그릴 때 쓰는 숫자 |
| [docs/art-guide.svg](docs/art-guide.svg), [docs/map-guide.svg](docs/map-guide.svg) | 위 문서에 들어가는 안내 그림 |
| [docs/PLAN.md](docs/PLAN.md) | 개발 계획. 2026-12-14 밤에 새로 썼음. 모습과 뜻의 짝은 5절, 실패와 회귀는 6절, 장면마다 맡는 일은 8절, 할 일의 순서는 10절에 있음 |
| [docs/archive/PLAN-2026-12-14.md](docs/archive/PLAN-2026-12-14.md) | 옛 개발 계획. 팀이 정한 것은 2절, 폴더 구조는 6절, 맵을 놓는 방법은 9절에 있음. 코드 주석에 나오는 절 번호는 이 문서를 가리킴 |
| [known-issues.md](known-issues.md) | 개발하다 밟은 함정의 목록. 코드를 고치기 전에 제목 줄을 훑어보면 됨 |
| [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md) | AI 도구가 읽는 작업 규칙. 팀원이 AI 도구로 작업할 때 지킬 것은 `CLAUDE.md` 맨 아래의 "팀원과 일할 때"에 있음 |
| [session_logs/](session_logs) | 날짜별 개발 일지 |

## 내려받아 이 PC에서 띄우기

그림 파일만 올릴 때는 이 준비가 필요 없음([CONTRIBUTING.md](CONTRIBUTING.md)의 "그림 파일만 올릴 때"). 코드를 고치거나 올리기 전에 테스트를 돌려 보려면 Git과 [Node.js](https://nodejs.org/) 26 이상이 필요함.

```
git clone https://github.com/tory-story/tory-prototype.git
cd tory-prototype
npm ci
```

| 명령 | 하는 일 |
|---|---|
| `npm ci` | 필요한 패키지를 내려받음. 처음 한 번과 `package-lock.json`이 바뀌었을 때 돌림 |
| `npm run dev` | 이 PC에서 게임을 띄움. 브라우저로 `http://localhost:5173`을 열면 되고, 파일을 고치면 화면이 바로 바뀜 |
| `npm test` | 자동 테스트를 돌림 |
| `npm run build` | 타입 검사를 하고 배포용 파일을 `dist/`에 만듦 |

이 PC에서 띄운 게임은 빌드 번호가 `local`로 시작하고, 디버그 키(숫자 키로 방 옮기기, R로 방 처음부터, M으로 전체 맵 보기)가 켜져 있음.
