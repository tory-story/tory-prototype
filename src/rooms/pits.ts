/**
 * 땅 위의 가시 띠(rooms.ts의 PitData.spikes)에서 네모의 아래 끝이 땅 윗면보다 낮은 깊이(m). 방 데이터(giSection.ts)와 그리기(view/roomView.ts)가 함께 쓴다.
 * rooms.ts에 두면 giSection.ts와 서로를 값으로 불러와 방 목록(ROOMS)이 비므로 따로 둔다.
 */
export const SPIKE_SINK = 0.3;
