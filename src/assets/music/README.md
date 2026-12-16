# 배경음악을 넣는 자리

게임에 깔리는 배경음악 파일을 넣는 폴더임. 2026-12-16에 개발 쪽이 무료 곡 둘을 골라 넣었음. 다른 곡으로 바꾸려면 같은 이름의 `.ogg` 파일로 덮어쓰면 됨.

| 이름 | 나는 때 | 지금 들어 있는 곡 |
|---|---|---|
| `road.ogg` | 길을 다니는 동안 | Paul Wortmann의 Dark Cavern Ambient 2번(2분) |
| `factory.ogg` | 폐품공장(#4~#9)을 다니는 동안 | 연출 담당이 고른 시안 A "잔향 공장"(64초, 2026-12-16 합성) |
| `battle.ogg` | 첫 전투와 보스전 | Juhani Junkala(SubspaceAudio)의 Epic Boss Battle(2분 3초) |

끝에서 처음으로 이어질 때 끊기지 않는 곡이어야 함. 한 개에 3MB를 넘지 않아야 하고, 넘으면 테스트에서 걸림.

음악의 크기는 튜닝 패널(F2)의 "소리" 폴더에서 맞출 수 있음. 곡마다의 크기와 음악이 바뀌는 때는 [src/audio/music.ts](../../audio/music.ts)에 있음.

## 출처

두 곡 모두 OpenGameArt에서 받았고 CC0(퍼블릭 도메인)이라 출처를 밝히지 않아도 사용할 수 있음. `battle.ogg`는 받은 WAV를 OGG로 바꾼 것임.

- Dark Cavern Ambient: https://opengameart.org/content/dark-cavern-ambient
- Boss Battle Music: https://opengameart.org/content/boss-battle-music
