import type Phaser from 'phaser';
import { paintCone, paintGlow, seeded } from '../art/passage';
import { ART_PX, paintBeyondDark, paintChain, paintDim, paintGate, paintGateLight, paintRack, paintShade, paintStore } from '../art/reception';
import type { GameConfig } from '../config/defaults';
import { RECEPTION } from '../config/receptionLook';
import { isWeaponId } from '../config/weapons';
import type { WeaponId } from '../config/weapons';
import { toPx } from '../physics/world';
import type { Point } from '../rooms/rooms';
import type { Simulation } from '../sim/simulation';
import { hostOf, rackSlots, storeSlots } from '../sim/weapons';
import { drawWeapon, WEAPON_LOOK, weaponGroup } from './guardView';
import { WEAPON_ART } from './weaponArt';

/**
 * 보스전 접수와 결투장 문(2026-12-16). 천장의 등이 흔들리며 진행자와 거치대만 비추고, E로 건넨 무기는 토리에게서 거치대로 포물선을 그리며
 * 날아가 고리에 걸려 흔들리다 멈춘다. 걸리는 순간 그 칸의 등이 무기의 색으로 켜진다. 진행자가 남은 무기를 보관 걸이에 거는 것도 같은 손맛이다.
 * 다 맡기면 문이 덜컥 걸렸다가 들리고, 문 너머의 빛이 바닥을 따라 길게 들어온다. 숫자는 config/receptionLook.ts, 그림은 art/reception.ts에 있다.
 *
 * 무엇이 어디 걸렸는지는 시뮬레이션이 정하고, 여기서는 새로 걸린 것을 보고 날아가는 모습만 만든다. 방을 다시 만들면 새로 만든다.
 */
const KEY = 'reception-';
const DEPTH = { dim: -9.5, gateLight: -7, gate: -6, prop: 14, weapon: 16, light: 17, flying: 22 };
const CONE = { width: 420, height: 400 };
const SHAFTS = { width: 450, height: 260 };

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));
/** 등이 켜지는 밝기. 번쩍 켜졌다가 한 번 꺼질 듯 흔들린 뒤 자리 잡는다 */
const strike = (since: number): number => (since <= 0 ? 0 : since < 0.05 ? 1 : since < 0.11 ? 0.3 : Math.min(1, 0.7 + (since - 0.11) * 1.5));

/** 맡긴 무기 하나. since는 걸린 뒤 지난 시간이고, 날아가는 동안에는 음수다. from은 날기 시작한 자리다(null이면 날지 않고 걸린다) */
interface Hung {
  since: number;
  from: Point | null;
}

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  tint?: number;
  alpha?: number;
  add?: boolean;
  turn?: number;
}

export interface ReceptionInput {
  /** 무기가 빠져나가는 자리(꼬리 끝, 독니는 입) */
  from: (kind: WeaponId) => Point;
  /** 카메라의 가운데 x(m) */
  viewX: number;
}

export class ReceptionView {
  /** 이번 프레임에 걸린 무기의 수와 문이 덜컥 걸린 수. RoomScene이 소리를 내고 화면을 흔든다 */
  hangs = 0;
  jolts = 0;
  private readonly scene: Phaser.Scene;
  private readonly sim: Simulation;
  private readonly config: GameConfig;
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  private readonly shapes: Phaser.GameObjects.Graphics;
  private readonly shown = new Set<string>();
  private readonly hung = new Map<string, Hung>();
  private readonly puffs: { x: number; y: number; vx: number; vy: number; age: number; color: number }[] = [];
  private readonly motes: { x: number; y: number; depth: number; phase: number }[];
  private readonly rnd = seeded(305);
  private time = 0;
  private started = false;
  /** 문이 열리기 시작한 뒤 지난 시간. 닫혀 있으면 null이다 */
  private opened: number | null = null;
  /** 천장 등의 기울기와 빠르기. 무기가 걸리거나 문이 덜컥하면 밀린다 */
  private readonly lamp = { angle: 0, speed: 0 };

  constructor(scene: Phaser.Scene, sim: Simulation, config: GameConfig) {
    this.scene = scene;
    this.sim = sim;
    this.config = config;
    this.shapes = scene.add.graphics().setDepth(DEPTH.weapon);
    const rnd = seeded(88);
    this.motes = Array.from({ length: RECEPTION.motes }, () => ({ x: rnd(), y: rnd(), depth: rnd(), phase: rnd() * Math.PI * 2 }));
  }

  /** 접수가 화면 가까이에 있고 보스전이 아직 시작되지 않았는지. 이때 통로의 그림을 미리 칠해 둔다 */
  get active(): boolean {
    return this.shown.size > 0 && this.sim.bossDuel?.phase === 'waiting';
  }

  update({ from, viewX }: ReceptionInput, dt: number): void {
    this.hangs = 0;
    this.jolts = 0;
    this.shapes.clear();
    this.shown.clear();
    const { sim } = this;
    const host = hostOf(sim.roomData);
    const boss = sim.bossDuel;
    if (host && boss) {
      this.time += dt;
      const before = boss.phase === 'waiting';
      const closed = sim.talkers.some(({ data, doorClosed }) => data.role === 'host' && doorClosed);
      this.follow(before, closed, from, dt);
      if (Math.abs(viewX - host.x) < RECEPTION.near) this.draw(host, before, dt);
    }
    for (const [name, image] of this.images) if (!this.shown.has(name)) image.setVisible(false);
  }

  /** 새로 걸린 무기와 열린 문을 알아챈다. 처음 볼 때 이미 걸리거나 열려 있던 것은 움직이지 않는다 */
  private follow(before: boolean, closed: boolean, from: ReceptionInput['from'], dt: number): void {
    const { sim, config } = this;
    const moving = sim.stowingWeapons.map(({ kind }) => kind);
    const rack = before ? rackSlots(sim.roomData, sim.state, config) : [];
    const store = storeSlots(sim.roomData, sim.state, config, moving);
    const now = new Set<string>();
    for (const [slots, flies] of [[rack, true], [store, false]] as const) {
      for (const slot of slots) {
        const { kind } = slot;
        if (kind === null || !isWeaponId(kind)) continue;
        now.add(kind);
        const item = this.hung.get(kind);
        if (!item) {
          const since = !this.started ? 99 : flies ? -RECEPTION.flight.seconds : -1e-6;
          this.hung.set(kind, { since, from: flies ? from(kind) : null });
          continue;
        }
        const flying = item.since < 0;
        item.since += dt;
        if (flying && item.since >= 0) this.land(slot, kind);
      }
    }
    for (const kind of [...this.hung.keys()]) if (!now.has(kind)) this.hung.delete(kind);
    if (closed) this.opened = null;
    else if (this.opened === null) this.opened = this.started ? 0 : 99;
    else {
      const { jolt } = RECEPTION.gate;
      if (this.opened < jolt && this.opened + dt >= jolt) {
        this.jolts += 1;
        this.lamp.speed += RECEPTION.lamp.kick * 3;
      }
      this.opened += dt;
    }
    this.started = true;
  }

  /** 무기가 고리에 걸렸다. 먼지가 튀고 천장의 등이 흔들린다 */
  private land({ x, y }: Point, kind: WeaponId): void {
    this.hangs += 1;
    this.lamp.speed += RECEPTION.lamp.kick * (this.rnd() < 0.5 ? -3.4 : 3.4);
    const { color } = this.config[weaponGroup(kind)];
    for (let i = 0; i < RECEPTION.dust.count; i += 1) {
      const turn = this.rnd() * Math.PI * 2;
      const speed = 0.3 + this.rnd() * 1.1;
      this.puffs.push({ x, y: y + 0.12, vx: Math.cos(turn) * speed, vy: Math.sin(turn) * speed * 0.7 - 0.2, age: 0, color: i % 3 === 0 ? color : 0xd8b48c });
    }
  }

  /** 문이 바닥에서 올라간 높이(m). 덜컥 걸린 뒤 무겁게 떼어져 빨라지고, 오르는 동안 사슬이 감기는 대로 조금씩 멈칫한다 */
  private get lift(): number {
    const { jolt, joltLift, liftFrom, seconds, up } = RECEPTION.gate;
    if (this.opened === null) return 0;
    const first = joltLift * smooth((this.opened - jolt) / 0.07);
    const rise = clamp01((this.opened - liftFrom) / seconds);
    return first + (up - joltLift) * rise ** 1.7 + 0.03 * Math.sin(rise * Math.PI * 8) * Math.min(1, rise * 8) * (1 - rise);
  }

  private draw(host: { id: string; x: number; y: number }, before: boolean, dt: number): void {
    const lift = this.lift;
    this.drawGate(lift, clamp01(lift / RECEPTION.gate.up), before);
    if (before) this.drawLamp(host, dt);
    this.drawRack(host, before);
    this.drawStore();
    this.drawPuffs(dt);
  }

  /** 천장에서 내려온 등과 빛줄기, 그 둘레의 어둠. 등은 저절로 조금씩 흔들리고, 밀리면 더 흔들리다 잦아든다 */
  private drawLamp(host: Point, dt: number): void {
    const { lamp, dark } = RECEPTION;
    this.lamp.speed += (-this.lamp.angle * 11 - this.lamp.speed * 0.9) * dt;
    this.lamp.angle += this.lamp.speed * dt;
    const angle = this.lamp.angle + lamp.sway * Math.sin(this.time * 1.1);
    const pivot = { x: host.x + lamp.x, y: host.y - lamp.up - lamp.cord };
    const bulb = { x: pivot.x - Math.sin(angle) * lamp.cord, y: pivot.y + Math.cos(angle) * lamp.cord };
    const flicker = 0.94 + 0.04 * Math.sin(this.time * 13) + 0.02 * Math.sin(this.time * 37);
    const reach = lamp.up * 1.02;
    const pool = bulb.x - Math.sin(angle) * reach;
    this.put('dim', this.paint('dim', 160, 110, (g) => paintDim(g, 160, 110)), { x: host.x + lamp.x, y: host.y - 1.7, w: 13, h: 9.4, depth: DEPTH.dim, alpha: dark.around });
    this.put('cord', this.dot(), { x: (pivot.x + bulb.x) / 2, y: (pivot.y + bulb.y) / 2, w: 0.025, h: lamp.cord, depth: DEPTH.gateLight, tint: 0x050505, turn: angle });
    this.put('shade', this.paint('shade', 64, 32, paintShade), { x: bulb.x, y: bulb.y - 0.02, w: 0.42, h: 0.21, depth: DEPTH.gateLight, turn: angle });
    this.put('cone', this.cone(), { x: (bulb.x + pool) / 2, y: bulb.y + reach / 2, w: lamp.width, h: reach, depth: DEPTH.light, tint: lamp.color, alpha: lamp.alpha * flicker, add: true, turn: angle });
    this.put('bulb', this.glow(), { x: bulb.x, y: bulb.y + 0.08, w: 1.1, h: 0.8, depth: DEPTH.light, tint: lamp.color, alpha: 0.8 * flicker, add: true });
    this.put('pool', this.glow(), { x: pool, y: host.y + 0.04, w: lamp.width * 1.5, h: 0.42, depth: DEPTH.light, tint: lamp.color, alpha: 0.5 * flicker, add: true });
    this.drawMotes(bulb, pool, host.y, dt);
  }

  /** 사슬에 매달린 문과, 문 아래로 새어 드는 결투장의 빛 */
  private drawGate(lift: number, open: number, before: boolean): void {
    const door = hostOf(this.sim.roomData)?.door;
    if (!door) return;
    const { gate, dark } = RECEPTION;
    const bottom = door.y - lift;
    const moving = this.opened !== null && this.opened > gate.jolt && open < 1;
    const x = door.x + (moving ? Math.sin(this.time * 71) * 0.008 : 0);
    if (before && open < 1) {
      this.put('beyond', this.paint('beyond', 128, 4, (g) => paintBeyondDark(g, 128, 4)), { x: door.x + 7.4, y: door.y - 1.4, w: 15, h: 11, depth: DEPTH.dim, alpha: dark.beyond * (1 - smooth(open * 1.3)) });
    }
    for (const side of [-0.13, 0.13]) {
      this.put(`chain${side}`, this.paint('chain', 16, 512, (g) => paintChain(g, 512)), { x: x + side, y: bottom - door.height - 1.28, w: 0.08, h: 2.56, depth: DEPTH.gate });
    }
    const gateKey = this.paint('gate', gate.width * ART_PX, door.height * ART_PX, (g) => paintGate(g, gate.width, door.height));
    this.put('gate', gateKey, { x, y: bottom - door.height / 2, w: gate.width, h: door.height, depth: DEPTH.gate });
    if (!before) return;
    // 닫혀 있을 때도 문 밑의 틈으로 빛이 조금 샌다
    const light = Math.max(0.16 + 0.04 * Math.sin(this.time * 2.1), smooth(open * 1.8));
    const reach = lerp(0.9, 6.4, smooth(open * 1.25));
    this.put('street', this.glow(), { x: door.x - reach * 0.36, y: door.y + 0.05, w: reach * 1.5, h: lerp(0.16, 0.5, open), depth: DEPTH.light, tint: gate.light, alpha: 0.95 * light, add: true });
    if (open <= 0.01) return;
    const h = Math.max(0.2, lift * 1.1);
    const shafts = this.paint('shafts', SHAFTS.width, SHAFTS.height, (g) => paintGateLight(g, SHAFTS.width, SHAFTS.height));
    this.put('shafts', shafts, { x: door.x - reach / 2 + 0.5, y: door.y - h / 2 + 0.06, w: reach + 1, h, depth: DEPTH.light, tint: gate.light, alpha: 0.5 * light, add: true });
    const burst = this.opened === null ? 0 : Math.exp(-Math.max(0, this.opened - gate.liftFrom - 0.5) * 1.2);
    this.put('bloom', this.glow(), { x: door.x + 0.3, y: door.y - lift * 0.45, w: 2 + 3.4 * open, h: 1 + lift * 1.6, depth: DEPTH.gateLight, tint: 0x7fe0c0, alpha: (0.12 + 0.4 * burst) * light, add: true });
  }

  /** 거치대와 맡긴 무기. 빈칸의 등은 건네기를 기다리는 동안 숨 쉬듯 깜빡이고, 걸리면 무기의 색으로 켜진다. 싸움이 시작되면 결투장으로 던져 빈다 */
  private drawRack(host: { id: string; x: number; y: number }, before: boolean): void {
    const { sim, config } = this;
    const { rack } = RECEPTION;
    const slots = rackSlots(sim.roomData, sim.state, config);
    if (slots.length === 0) return;
    const left = slots[0].x - rack.margin;
    const width = slots[slots.length - 1].x + rack.margin - left;
    const height = rack.height + 0.1;
    const key = this.paint(`rack-${slots.length}`, width * ART_PX, height * ART_PX, (g) => paintRack(g, width, height, 0.1, rack.post, slots.map(({ x }) => x - left)));
    this.put('rack', key, { x: left + width / 2, y: host.y - height / 2, w: width, h: height, depth: DEPTH.prop });
    if (!before) return;
    const waiting = sim.state.talkedTo.includes(host.id) && sim.state.weapon !== null;
    slots.forEach((slot, i) => {
      const lamp = { x: slot.x, y: host.y - rack.height - rack.lampUp };
      const item = slot.kind === null ? undefined : this.hung.get(slot.kind);
      if (item && slot.kind !== null && isWeaponId(slot.kind)) this.drawItem(slot.kind, item, slot, lamp, 1, `slot${i}`);
      else this.drawBulb(`slot${i}`, lamp, 0xffe2b0, waiting ? 0.4 + 0.35 * Math.sin(this.time * 4.4) : 0.1, 0);
    });
  }

  /** 진행자가 남은 무기를 거는 벽의 걸이. 결투장에 가져가지 않는 것이라 등은 흐리게 켜진다 */
  private drawStore(): void {
    const { sim, config } = this;
    const moving = sim.stowingWeapons;
    const slots = storeSlots(sim.roomData, sim.state, config, moving.map(({ kind }) => kind));
    if (slots.length === 0) return;
    const { store } = RECEPTION;
    const left = Math.min(...slots.map(({ x }) => x)) - store.margin;
    const width = Math.max(...slots.map(({ x }) => x)) + store.margin - left;
    const height = store.board + 0.12;
    const key = this.paint(`store-${slots.length}`, width * ART_PX, height * ART_PX, (g) => paintStore(g, width, store.board, slots.map(({ x }) => x - left)));
    this.put('store', key, { x: left + width / 2, y: slots[0].y - store.board + height / 2, w: width, h: height, depth: DEPTH.prop });
    slots.forEach((slot, i) => {
      const item = slot.kind === null ? undefined : this.hung.get(slot.kind);
      if (item && slot.kind !== null && isWeaponId(slot.kind)) this.drawItem(slot.kind, item, slot, { x: slot.x, y: slot.y - store.board - 0.06 }, 0.4, `peg${i}`);
    });
    for (const { kind, x, y } of moving) if (isWeaponId(kind)) this.placeWeapon(kind, x, y, Math.sin(this.time * 9) * 0.25, DEPTH.flying);
  }

  /** 날아가거나 걸려 흔들리는 무기와 그 칸의 등. slot은 고리가 달린 가로대의 자리다 */
  private drawItem(kind: WeaponId, item: Hung, slot: Point, lamp: Point, power: number, name: string): void {
    const { flight, swing } = RECEPTION;
    const { color } = this.config[weaponGroup(kind)];
    const hook = { x: slot.x, y: slot.y + 0.12 };
    const { from } = item;
    if (item.since < 0 && from) {
      const path = (t: number): Point => ({ x: lerp(from.x, hook.x, t), y: lerp(from.y, hook.y + swing.hook, t) - flight.arc * 4 * t * (1 - t) });
      const t = clamp01(1 + item.since / flight.seconds);
      for (let k = 1; k <= flight.trail && t - k * 0.045 > 0; k += 1) {
        const fade = 1 - k / (flight.trail + 1);
        this.put(`${name}-trail${k}`, this.glow(), { ...path(t - k * 0.045), w: 0.5 * fade, h: 0.5 * fade, depth: DEPTH.flying - 0.1, tint: color, alpha: 0.55 * fade, add: true });
      }
      const at = path(t);
      this.placeWeapon(kind, at.x, at.y, (t - 1) * flight.turns * Math.PI * 2 * (hook.x >= from.x ? 1 : -1), DEPTH.flying);
      return;
    }
    const since = Math.max(0, item.since);
    const turn = since > 3 ? 0 : swing.angle * Math.exp(-since * swing.damp) * Math.cos(since * swing.speed);
    this.placeWeapon(kind, hook.x - Math.sin(turn) * swing.hook, hook.y + Math.cos(turn) * swing.hook, turn, DEPTH.weapon);
    this.drawBulb(name, lamp, color, strike(since) * power, Math.exp(-since * 5) * power);
    // 등 아래로 무기를 비추는 짧은 빛
    this.put(`${name}-beam`, this.cone(), { x: lamp.x, y: lamp.y + 0.5, w: 0.75, h: 1, depth: DEPTH.light, tint: color, alpha: 0.75 * strike(since) * power, add: true });
  }

  private drawBulb(name: string, { x, y }: Point, color: number, level: number, burst: number): void {
    const size = 0.34 + 1.5 * burst;
    this.put(`${name}-glow`, this.glow(), { x, y, w: size, h: size, depth: DEPTH.light, tint: color, alpha: level, add: true });
    this.put(`${name}-core`, this.glow(), { x, y, w: 0.13, h: 0.13, depth: DEPTH.light, tint: 0xffffff, alpha: level * 0.9, add: true });
    if (burst > 0.03) this.put(`${name}-flare`, this.glow(), { x, y, w: 2.6 * burst, h: 0.07, depth: DEPTH.light, tint: color, alpha: burst, add: true });
  }

  /** 무기 하나를 그림의 가운데가 (x, y)에 오게 놓는다. 그림이 없는 무기는 땅에 놓였을 때와 같은 도형이다 */
  private placeWeapon(kind: WeaponId, x: number, y: number, turn: number, depth: number): void {
    const art = WEAPON_ART[kind];
    if (art && this.config.frames.weaponArt && this.scene.textures.exists(art.key)) {
      this.put(`weapon-${kind}`, art.key, { x, y, w: art.width / ART_PX, h: art.height / ART_PX, depth, turn });
      return;
    }
    const length = WEAPON_LOOK.groundLength;
    const direction = { x: -Math.sin(turn), y: Math.cos(turn) };
    drawWeapon(this.shapes, kind, { x: x - (direction.x * length) / 2, y: y - (direction.y * length) / 2 }, direction, length, this.config[weaponGroup(kind)].color);
  }

  /** 등불 속을 떠다니는 먼지. 빛줄기 속에서만 보인다 */
  private drawMotes(bulb: Point, pool: number, floor: number, dt: number): void {
    this.motes.forEach((mote, i) => {
      mote.y = (mote.y + dt * (0.012 + 0.02 * mote.depth)) % 1;
      const t = mote.y;
      const side = (mote.x * 2 - 1) * lerp(0.1, RECEPTION.lamp.width * 0.42, t) + 0.12 * Math.sin(this.time * 0.6 + mote.phase);
      const size = 0.03 + 0.05 * mote.depth ** 2;
      this.put(`mote${i}`, this.glow(), {
        x: lerp(bulb.x, pool, t) + side,
        y: lerp(bulb.y + 0.2, floor, t),
        w: size,
        h: size,
        depth: DEPTH.light,
        tint: 0xffe6c4,
        alpha: Math.sin(Math.PI * t) * smooth((1 - Math.abs(mote.x * 2 - 1)) * 1.6) * (0.55 + 0.4 * Math.sin(this.time * 1.5 + mote.phase)),
        add: true,
      });
    });
  }

  private drawPuffs(dt: number): void {
    const { seconds } = RECEPTION.dust;
    for (let i = this.puffs.length - 1; i >= 0; i -= 1) {
      const puff = this.puffs[i];
      puff.age += dt;
      if (puff.age >= seconds) {
        this.puffs.splice(i, 1);
        continue;
      }
      puff.vx *= Math.exp(-dt * 3.4);
      puff.vy = puff.vy * Math.exp(-dt * 3.4) + 0.7 * dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
    }
    this.puffs.forEach(({ x, y, age, color }, i) => {
      const gone = age / seconds;
      const size = 0.05 + 0.09 * gone;
      this.put(`puff${i}`, this.glow(), { x, y, w: size, h: size, depth: DEPTH.light, tint: color, alpha: 1 - gone, add: true });
    });
  }

  // ---- 그림 놓기 ----

  /** 방의 자리와 크기(m)로 놓는다 */
  private put(name: string, texture: string, { x, y, w, h, depth, tint = 0xffffff, alpha = 1, add = false, turn = 0 }: Spot): void {
    let image = this.images.get(name);
    if (!image) {
      image = this.scene.add.image(0, 0, texture).setBlendMode(add ? 'ADD' : 'NORMAL');
      this.images.set(name, image);
    }
    if (image.texture.key !== texture) image.setTexture(texture);
    image.setDepth(depth).setPosition(toPx(x), toPx(y)).setDisplaySize(toPx(w), toPx(h)).setRotation(turn).setTint(tint).setAlpha(clamp01(alpha)).setVisible(alpha > 0.004);
    this.shown.add(name);
  }

  private paint(name: string, width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): string {
    const key = KEY + name;
    if (this.scene.textures.exists(key)) return key;
    const made = this.scene.textures.createCanvas(key, Math.ceil(width), Math.ceil(height));
    if (made) {
      draw(made.getContext());
      made.refresh();
    }
    return key;
  }

  private glow(): string {
    return this.paint('glow', 128, 128, (g) => paintGlow(g, 128));
  }

  private cone(): string {
    return this.paint('cone', CONE.width, CONE.height, (g) => paintCone(g, CONE.width, CONE.height));
  }

  private dot(): string {
    return this.paint('dot', 4, 4, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 4, 4);
    });
  }

  destroy(): void {
    for (const image of this.images.values()) image.destroy();
    this.images.clear();
    this.shapes.destroy();
    for (const key of this.scene.textures.getTextureKeys()) if (key.startsWith(KEY)) this.scene.textures.remove(key);
  }
}
