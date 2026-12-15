import RAPIER from '@dimforge/rapier2d-compat';
import { dialogueLines, TALKER_NAMES } from '../config/dialogue';
import type { DialogueKey, TalkerRole } from '../config/dialogue';
import type { GameConfig } from '../config/defaults';
import { collisionGroups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/world';
import type { Point, TalkerData } from '../rooms/rooms';

/** 화면에 띄울 대사 한 줄 */
export interface Dialogue {
  /** 말을 건 인물의 id */
  talker: string;
  /** 이름 칸. 비어 있으면 이름 칸을 띄우지 않는다. */
  speaker: string;
  text: string;
  /** 같은 상자의 끝에 작게 붙는 속마음(DialogueLine.aside). 없으면 빈 글이다. */
  aside: string;
}

/** 대사 키의 줄들을 화면에 띄울 대사로 바꾼다. 이름 칸은 역할의 이름이고, 줄마다 바꾸거나 비울 수 있다. talker는 말하는 인물의 id다. */
export function spokenLines(key: DialogueKey, role: TalkerRole, talker: string): Dialogue[] {
  const name = TALKER_NAMES[role];
  return dialogueLines(key).map((line) => ({
    talker,
    speaker: line.speaker === undefined ? name : (line.speaker ?? ''),
    text: line.text,
    aside: line.aside ?? '',
  }));
}

/**
 * 방에 놓인 대화하는 인물 하나와 그 문(PLAN 7.8). 문은 지형처럼 몸, 꼬리, 물건을 모두 막는다.
 * 문이 열려 있는지는 상태의 talkedTo가 정하므로, 회귀로 방을 다시 만들면 저장한 때의 모습으로 돌아간다.
 * 말을 걸어도 저장하지 않는다. 저장은 장면의 입구가 맡는다(sim/simulation.ts의 passSavePoints).
 */
export class Talker {
  readonly data: TalkerData;
  /** 지금 선 자리(발밑). 처음에는 방 데이터의 자리이고, #1의 친구 인물은 놀이(sim/friendPlay.ts)가 옮긴다. */
  x: number;
  y: number;
  /** 참이면 말을 걸 수 없다. 친구 인물은 처음 자리에 서 있을 때만 말을 걸 수 있다. */
  silent = false;
  private readonly world: RAPIER.World;
  private door: RAPIER.Collider | null = null;

  constructor(physics: PhysicsWorld, data: TalkerData, doorOpen: boolean) {
    this.data = data;
    this.x = data.x;
    this.y = data.y;
    this.world = physics.raw;
    if (data.door && !doorOpen) {
      const { x, y, width, height } = data.door;
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y - height / 2));
      const desc = RAPIER.ColliderDesc.cuboid(width / 2, height / 2).setCollisionGroups(collisionGroups('Terrain'));
      this.door = this.world.createCollider(desc, body);
    }
  }

  get id(): string {
    return this.data.id;
  }

  /** 문이 앞길을 막고 있는지 */
  get doorClosed(): boolean {
    return this.door !== null;
  }

  openDoor(): void {
    if (!this.door) return;
    this.world.removeCollider(this.door, true);
    this.door = null;
  }

  /**
   * 토리의 몸통 중심이 감지 영역 안에 있는지. 인물의 발밑보다 talkBelow 넘게 아래에 있으면 아니다. #4의 인물은 발판 위에 서 있어서,
   * 아래 바닥에서 뛰어오르며 말을 걸지 못하게 한다(2026-12-08).
   */
  hears({ x, y }: Point, { talk }: GameConfig): boolean {
    if (this.silent) return false;
    return Math.abs(x - this.x) <= talk.talkRange && this.y - y <= talk.talkHeight && y - this.y <= talk.talkBelow;
  }

  /** 인물을 옮긴다(발밑) */
  moveTo({ x, y }: Point): void {
    this.x = x;
    this.y = y;
  }

  /** 이 인물의 대사를 처음 줄부터 차례로. 줄마다 이름 칸이 따로다(config/dialogue.ts). */
  dialogue(): Dialogue[] {
    const { id, role, lines } = this.data;
    return spokenLines(lines, role, id);
  }
}
