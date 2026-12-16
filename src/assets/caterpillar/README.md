첫 전투 방의 덤불과 애벌레 그림을 넣는 폴더임. 원본은 2026-12-16에 팀 피그마에서 받은 애벌레 여섯 장과 덤불 두 장임.

- `bush-wide.png`, `bush-hang.png`: 천장에 매달린 덤불 둘. 싸움이 시작되면 자라 내려오고, 잎 아래로 애벌레가 얼굴을 내밀고 떨어짐. `traps`의 `vine-hang-wide.png`, `vine-hang-corner.png`와 같은 그림이라 게임은 이쪽만 불러옴.
- `crawl-1.png`~`crawl-6.png`: 기어가는 애벌레. 여섯 장에 0.4m를 감. 매달리기, 떨어지기, 달라붙기, 타기도 이 장을 돌리고 늘여서 만듦.
- `cover-1.png`, `cover-2.png`: 토리의 눈에 붙었을 때 화면을 크게 덮는 애벌레. 몸을 구부린 4번과 5번 장을 큰 채로 넣은 것임.

애벌레는 모두 왼쪽을 봄. 덤불과 `crawl`은 그림 200px이 게임의 1m임. 여섯 장은 판의 크기(196×100)와 발이 닿는 줄(위에서 94px)이 같아야 넘길 때 흔들리지 않음.

애벌레를 새로 그리면 `caterpillar_01.png`~`caterpillar_06.png`으로 한 폴더에 모아 `python tools/caterpillar-art.py <폴더>`를 돌리면 이 폴더의 여덟 장이 만들어짐. 덤불을 새로 그리면 `tools/prop-art.py`로 줄여 넣고, 얼굴을 내미는 자리와 불이 붙는 자리를 `src/config/caterpillars.ts`의 `BUSH_SHAPES`에서 함께 고쳐야 함. 덤불이 걸리는 자리는 `src/rooms/giSection.ts`에 있음.

흔들림, 떨어지는 잎, 불과 연기는 게임이 그리므로 그림에는 넣지 않아도 됨.
