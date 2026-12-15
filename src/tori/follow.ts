/** 2차 추종의 세 값. 튜닝 패널에는 Hz, 감쇠비, 처음 반응으로 나온다. */
export interface FollowSpec {
  /** 고유 진동수(Hz). 클수록 빨리 따라간다. */
  hz: number;
  /** 감쇠비 ζ. 1보다 작으면 목표를 지나쳤다 돌아오고, 1이면 출렁이지 않는다. */
  damping: number;
  /** 처음 반응 r. 0이면 천천히 출발하고, 1이면 바로 따라가기 시작하고, 1보다 크면 앞질러 나간다. */
  response: number;
}

/**
 * 목표를 부드럽게 따라가는 2차 시스템. y + k1·y' + k2·y'' = x + k3·x' 를 푼다.
 * t3ssel8r의 "Giving Personality to Procedural Animations using Math"(2022)의 방식이다.
 * 목표가 한 스텝에 튀어도 값과 속도는 이어지므로, 자세를 이 계산으로 내면 그림이 끊기지 않는다.
 * 반-암시적 오일러로 적분하고, 스텝이 커도 발산하지 않게 k2에 하한을 둔다(같은 글의 안정 조건).
 * Phaser도 Rapier도 쓰지 않는다.
 */
export class Follow {
  value: number;
  velocity = 0;
  private previous: number;

  constructor(value = 0) {
    this.value = value;
    this.previous = value;
  }

  /** 목표도 같은 값에 있는 것으로 보고 멈춘 채 둔다 */
  reset(value: number, velocity = 0): void {
    this.value = value;
    this.velocity = velocity;
    this.previous = value;
  }

  /** 값과 속도를 바깥에서 고친다(제한이나 바닥이 막았을 때). 목표는 그대로 둔다. */
  correct(value: number, velocity: number): void {
    this.value = value;
    this.velocity = velocity;
  }

  /** 속도에 더한다. 착지나 버둥거림처럼 한 번 툭 치는 반응에 쓴다. */
  kick(amount: number): void {
    this.velocity += amount;
  }

  update(dt: number, target: number, { hz, damping, response }: FollowSpec): number {
    const w = 2 * Math.PI * Math.max(hz, 1e-3);
    const z = Math.max(damping, 0);
    const k1 = (2 * z) / w;
    const k2 = 1 / (w * w);
    const k3 = (response * z) / w;
    const targetVelocity = (target - this.previous) / dt;
    this.previous = target;
    const stable = Math.max(k2, (dt * dt) / 2 + (dt * k1) / 2, dt * k1);
    this.value += dt * this.velocity;
    this.velocity += (dt * (target + k3 * targetVelocity - this.value - k1 * this.velocity)) / stable;
    return this.value;
  }
}

/**
 * 정해진 시간 안에 목표로 옮겨 가는 값. 지금의 값, 속도, 가속에서 출발해 목표에서 속도와 가속이 0이 되는
 * 5차 곡선(최소 저크 궤적)을 따른다. 처음과 끝이 천천히 움직이고, 가는 도중에 목표가 바뀌어도 값, 속도, 가속이 모두 이어진다.
 * 2차 추종은 빠르게 걸면 첫 스텝에 속도가 한꺼번에 붙어 튀어 보였다(돌아서기). 정해진 시간에 끝나야 하는 동작에 쓴다.
 */
export class Glide {
  value: number;
  velocity = 0;
  acceleration = 0;
  private target: number;
  private from = { value: 0, velocity: 0, acceleration: 0 };
  private time = 0;
  private duration = 0;

  constructor(value: number) {
    this.value = value;
    this.target = value;
  }

  /** 값을 바깥에서 정한 자리에 멈춰 둔다. 공격 동작이 몸을 돌린 뒤 평소의 돌아서기로 넘겨줄 때 쓴다. */
  reset(value: number, velocity = 0): void {
    this.value = value;
    this.target = value;
    this.velocity = velocity;
    this.acceleration = 0;
    this.time = this.duration;
  }

  /** 목표가 바뀌었으면 지금 상태에서 새 곡선을 잡는다 */
  update(dt: number, target: number, seconds: number): number {
    if (target !== this.target) {
      this.target = target;
      this.from = { value: this.value, velocity: this.velocity, acceleration: this.acceleration };
      this.time = 0;
      this.duration = Math.max(seconds, dt);
    }
    if (this.time >= this.duration) {
      this.value = this.target;
      this.velocity = 0;
      this.acceleration = 0;
      return this.value;
    }
    this.time = Math.min(this.time + dt, this.duration);
    const T = this.duration;
    const { value: x0, velocity: v0, acceleration: a0 } = this.from;
    const x1 = this.target;
    const c3 = (20 * (x1 - x0) - 12 * v0 * T - 3 * a0 * T * T) / (2 * T ** 3);
    const c4 = (30 * (x0 - x1) + 16 * v0 * T + 3 * a0 * T * T) / (2 * T ** 4);
    const c5 = (12 * (x1 - x0) - 6 * v0 * T - a0 * T * T) / (2 * T ** 5);
    const t = this.time;
    this.value = x0 + v0 * t + (a0 / 2) * t * t + c3 * t ** 3 + c4 * t ** 4 + c5 * t ** 5;
    this.velocity = v0 + a0 * t + 3 * c3 * t * t + 4 * c4 * t ** 3 + 5 * c5 * t ** 4;
    this.acceleration = a0 + 6 * c3 * t + 12 * c4 * t * t + 20 * c5 * t ** 3;
    return this.value;
  }
}

/** 각도 target을 reference에서 짧은 쪽으로 가깝게 옮긴다(2π의 배수만큼). 각도를 추종할 때 한 바퀴 돌지 않게 한다. */
export function nearAngle(target: number, reference: number): number {
  const turn = Math.PI * 2;
  return target - Math.round((target - reference) / turn) * turn;
}

/** 0~1을 천천히 시작해 천천히 끝나게 */
export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** |x|가 knee까지는 그대로 두고, 그 너머는 limit에 부드럽게 다가가게 누른다. 기울기가 이어져 자세가 꺾이지 않는다. */
export function softLimit(x: number, knee: number, limit: number): number {
  const a = Math.abs(x);
  if (a <= knee || limit <= knee) return Math.sign(x) * Math.min(a, Math.max(limit, 0));
  const room = limit - knee;
  return Math.sign(x) * (knee + room * Math.tanh((a - knee) / room));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
