import Phaser from 'phaser';
import { PPM } from '../config/defaults';
import { MAP_VIEW } from '../config/mapView';
import type { WeaponId } from '../config/weapons';
import { addressAt, cutLinks, fixed2, layoutSheet, roomAt, roomName, sheetBounds, sheetRect, standSpot, toSheet } from '../rooms/mapSheet';
import type { Rect, SheetRoom, StandBody } from '../rooms/mapSheet';
import { findRoom, wallKey } from '../rooms/rooms';
import { WEAPON_DEFAULTS } from '../config/weapons';
import type { LiftData, Point, RoomData } from '../rooms/rooms';
import { queueBackdrops, releaseUnusedBackdrops } from '../view/backdrops';
import { WEAPON_ART } from '../view/weaponArt';

/** RoomScene이 전체 맵 보기를 열 때 넘기는 것 */
export interface MapSceneData {
  /** 한 장에 놓을 방. 첫 방이 제자리다(rooms/mapSheet.ts의 layoutSheet). */
  rooms: readonly RoomData[];
  /**
   * 플레이어 지도(PLAN 2.10). 있으면 다녀간 맵 그림(pictures)과 본 적 있는 잠긴 문과 가시덤불(marks, id)과 토리만 그리고,
   * 충돌 선, 이름표, 순간이동은 없다. 없으면(디버그 키가 켜져 있으면) 개발자용 전체 맵 보기다. 상태의 mapSeen에서 온다.
   */
  player: { pictures: readonly string[]; marks: readonly string[] } | null;
  /** 이미 열린 문(말을 건 인물의 id, 연 열쇠 문의 id)과 연 덩굴 벽과 가시덤불의 id. 플레이어 지도는 이것을 그리지 않는다. */
  opened: readonly string[];
  /** 토리가 지금 있는 방과 몸통 중심 */
  current: { room: number; torso: Point };
  /** 회귀하면 서는 방과 장면(체크포인트). 저장 지점을 지나기 전이면 scene이 null이다. */
  checkpoint: { room: number; scene: number | null };
  /** 방마다 땅에 놓인 무기(발밑 가운데, 방 좌표)와 토리가 꼬리 끝에 단 무기(sim/weapons.ts의 groundWeapons, 상태의 weapon) */
  weapons: { lying: readonly { room: number; kind: WeaponId; at: Point }[]; held: string | null };
  body: StandBody;
  /** 땅을 누르면 그 방의 발밑 자리(spot)를 넘긴다. RoomScene이 맵 보기를 닫고 토리를 옮긴다. */
  teleport(room: number, spot: Point): void;
  /** 장면 번호 이름표를 누르면 그 방의 장면 번호를 넘긴다. RoomScene이 맵 보기를 닫고 그 장면으로 건너뛴다. */
  skipToScene(room: number, scene: number): void;
  notify(message: string): void;
}

const FONT = "system-ui, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";
const C = MAP_VIEW.colors;
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const textureKey = (file: string): string => `backdrop-${file}`;

/**
 * 개발자용 전체 맵 보기(2026-12-05 사용자 요청). 디버그 키가 켜져 있을 때 M으로 열고, 열려 있는 동안 RoomScene은 멈춘다.
 * 모든 방을 한 장에 놓아(rooms/mapSheet.ts) 맵 그림, 충돌 선, 끊기는 선과 그 이어짐, 토리와 시작 자리, 장면의 번호와 입구와 저장 지점을
 * 보여 주고, 땅을 누르면 그 자리로 토리를 옮긴다. 장면 번호 이름표를 누르면 그 장면으로 건너뛴다(PLAN 10절 묶음 카). 선, 점, 글자가 배율과 상관없이 같은 크기로 보이도록 카메라는 움직이지 않고,
 * 시트 좌표를 화면 좌표로 바꿔 그린다(그림은 자리와 크기만 바꾼다).
 */
export class MapScene extends Phaser.Scene {
  // Phaser.Scene에 data(DataManager)가 있어서 다른 이름을 쓴다
  private opened!: MapSceneData;
  /** 닫을 때 그림을 남길 방. 순간이동하면 옮겨 갈 방이다. */
  private keepRoom = 0;
  private layout: SheetRoom[] = [];
  private bounds!: Rect;
  /** 화면 1px당이 아니라 1m당 화면 px */
  private zoom = 1;
  private minZoom = 1;
  private maxZoom = 1;
  /** 화면 왼쪽 위(0, 0)에 오는 시트 좌표 */
  private origin: Point = { x: 0, y: 0 };
  /** 720px 캔버스에 대한 배율 */
  private unit = 1;
  private images: { image: Phaser.GameObjects.Image; entry: SheetRoom; rect: Rect }[] = [];
  /** line은 그림의 왼쪽 위에서 몇 줄 아래에 놓는지다. scene이 있으면 누를 수 있는 장면 번호 이름표다. */
  private labels: { text: Phaser.GameObjects.Text; at: Point; above: boolean; line?: number; scene?: { room: number; number: number } }[] = [];
  /** 무기 자리. at은 발밑 가운데(시트 좌표)이고, 무기 그림은 그 위에, 이름표는 그림 위에 놓는다. held면 토리가 단 무기라 토리 옆에 이름표만 놓는다. */
  private weaponMarks: { at: Point; icon: Phaser.GameObjects.Image | null; text: Phaser.GameObjects.Text; held: boolean }[] = [];
  private still!: Phaser.GameObjects.Graphics;
  private moving!: Phaser.GameObjects.Graphics;
  private readout!: Phaser.GameObjects.Text;
  private press: { x: number; y: number; origin: Point; dragging: boolean } | null = null;
  private pointer: Point | null = null;

  constructor() {
    super('Map');
  }

  create(data: MapSceneData): void {
    this.opened = data;
    this.keepRoom = data.current.room;
    this.images = [];
    this.labels = [];
    this.weaponMarks = [];
    this.press = null;
    this.pointer = null;
    const { width, height } = this.scale;
    this.unit = height / MAP_VIEW.baseHeight;
    this.layout = layoutSheet(data.rooms, MAP_VIEW.roomGap);
    this.bounds = data.player ? this.visitedBounds(data.player.pictures) : sheetBounds(this.layout);

    this.add.rectangle(0, 0, width, height, C.background).setOrigin(0, 0).setDepth(-100);
    this.still = this.add.graphics().setDepth(0);
    this.moving = this.add.graphics().setDepth(20);
    if (!data.player) {
      this.addLabels();
      this.addWeapons();
    }
    this.readout = this.text('', MAP_VIEW.readoutSize).setPosition(12 * this.unit, 10 * this.unit).setDepth(30);
    this.addHint();
    this.addLegend();
    this.fit();
    this.loadPictures();

    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => this.onWheel(pointer, dy));
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.onDown(pointer));
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => this.onMove(pointer));
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => this.onUp(pointer));
    // 창 크기가 바뀌면 화면 크기도 바뀐다(ui/viewFit.ts). 범례와 안내까지 새 크기에 맞게 다시 연다
    const reopen = (): void => void this.scene.restart(this.opened);
    this.scale.on(Phaser.Scale.Events.RESIZE, reopen);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, reopen);
      this.cleanUp();
    });
  }

  /** 다녀간 그림을 모두 덮는 네모. 다녀간 그림이 없으면 방 전체다. 처음 열 때 이 네모가 화면에 들어오게 한다. */
  private visitedBounds(pictures: readonly string[]): Rect {
    const rects = this.layout.flatMap((entry) =>
      (entry.room.backdrops ?? [])
        .filter(({ file }) => pictures.includes(file))
        .map((b) => {
          const p = toSheet(entry, b);
          return { left: p.x, top: p.y, right: p.x + b.width, bottom: p.y + b.height };
        }),
    );
    if (rects.length === 0) return sheetBounds(this.layout);
    return {
      left: Math.min(...rects.map((r) => r.left)),
      top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    };
  }

  /** 지도에 그릴 그림인지. 플레이어 지도에서는 다녀간 그림만 그린다. */
  private shows(file: string): boolean {
    return !this.opened.player || this.opened.player.pictures.includes(file);
  }

  // ---- 화면 좌표 ----

  private toScreen(p: Point): Point {
    return { x: (p.x - this.origin.x) * this.zoom, y: (p.y - this.origin.y) * this.zoom };
  }

  private toSheetPoint(x: number, y: number): Point {
    return { x: this.origin.x + x / this.zoom, y: this.origin.y + y / this.zoom };
  }

  /** 전체가 화면에 들어오게 하고, 가장자리에 화면 폭의 5%씩 여백을 둔다 */
  private fit(): void {
    const { width, height } = this.scale;
    const margin = width * MAP_VIEW.marginRatio;
    const [w, h] = [this.bounds.right - this.bounds.left, this.bounds.bottom - this.bounds.top];
    this.minZoom = Math.min((width - 2 * margin) / w, (height - 2 * margin) / h);
    this.maxZoom = Math.max(this.minZoom, PPM * MAP_VIEW.maxZoomOfGame);
    this.zoom = this.minZoom;
    this.origin = {
      x: (this.bounds.left + this.bounds.right) / 2 - width / 2 / this.zoom,
      y: (this.bounds.top + this.bounds.bottom) / 2 - height / 2 / this.zoom,
    };
    this.redraw();
  }

  // ---- 그림 ----

  /** 방마다의 맵 그림. 아직 불러오지 않은 그림(지금 방이 아닌 방의 것)은 불러온 뒤에 놓는다. */
  private loadPictures(): void {
    let queued = 0;
    for (const { room } of this.layout) queued += queueBackdrops(this, room);
    this.placePictures();
    if (queued === 0) return;
    this.load.once(Phaser.Loader.Events.COMPLETE, () => this.placePictures());
    this.load.start();
  }

  private placePictures(): void {
    for (const entry of this.layout) {
      for (const backdrop of entry.room.backdrops ?? []) {
        const key = textureKey(backdrop.file);
        if (!this.shows(backdrop.file) || !this.textures.exists(key) || this.images.some(({ image }) => image.texture.key === key)) continue;
        const { x, y } = toSheet(entry, backdrop);
        const rect = { left: x, top: y, right: x + backdrop.width, bottom: y + backdrop.height };
        this.images.push({ image: this.add.image(0, 0, key).setOrigin(0, 0).setDepth(-50), entry, rect });
      }
    }
    this.redraw();
  }

  private text(content: string, size: number, color = '#ffffff'): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, content, { fontFamily: FONT, fontSize: `${size * this.unit}px`, color, resolution: 2 })
      .setStroke('#000000', 3 * this.unit);
  }

  /** 맵 그림마다 파일 이름(코드의 식별자), 방마다 방 이름. 새 이름은 짓지 않는다. */
  private addLabels(): void {
    for (const entry of this.layout) {
      const room = sheetRect(entry);
      this.labels.push({ text: this.text(roomName(entry.room), MAP_VIEW.labelSize, css(C.roomFrame)), at: { x: room.left, y: room.top }, above: true });
      for (const backdrop of entry.room.backdrops ?? []) {
        this.labels.push({ text: this.text(backdrop.file, MAP_VIEW.labelSize), at: toSheet(entry, backdrop), above: false });
      }
      // 장면 번호. 그 장면의 맵 그림마다 파일 이름 밑에 단다. 누르면 그 장면으로 건너뛴다.
      for (const scene of entry.room.scenes ?? []) {
        for (const backdrop of (entry.room.backdrops ?? []).filter(({ file }) => scene.pictures.includes(file))) {
          const text = this.text(`#${scene.number}`, MAP_VIEW.sceneLabelSize, css(scene.save ? C.checkpoint : C.scene));
          this.labels.push({ text, at: toSheet(entry, backdrop), above: false, line: 1, scene: { room: entry.room.number, number: scene.number } });
        }
      }
      for (const exit of entry.room.exits ?? []) {
        const target = findRoom(exit.to);
        if (target) continue;
        const at = toSheet(entry, { x: exit.x, y: exit.y - exit.height });
        this.labels.push({ text: this.text(`방 ${exit.to} 없음`, MAP_VIEW.labelSize, css(C.deadEnd)), at, above: true });
      }
    }
    for (const { text } of this.labels) text.setDepth(10);
  }

  /** 땅에 놓인 무기마다 무기 그림(받은 것만)과 이름표(코드의 식별자), 토리가 단 무기의 이름표(2026-12-12 사용자 요청). */
  private addWeapons(): void {
    const { lying, held } = this.opened.weapons;
    for (const { room, kind, at } of lying) {
      const entry = this.layout.find((e) => e.room.number === room);
      if (!entry) continue;
      const art = WEAPON_ART[kind];
      const icon = art && this.textures.exists(art.key) ? this.add.image(0, 0, art.key).setOrigin(0.5, 1).setDepth(9) : null;
      const text = this.text(kind, MAP_VIEW.labelSize, css(C.weapon)).setOrigin(0.5, 1).setDepth(10);
      this.weaponMarks.push({ at: toSheet(entry, at), icon, text, held: false });
    }
    const here = this.layout.find((e) => e.room.number === this.opened.current.room);
    if (held && here) {
      const text = this.text(held, MAP_VIEW.labelSize, css(C.weapon)).setOrigin(0, 0.5).setDepth(10);
      this.weaponMarks.push({ at: toSheet(here, this.opened.current.torso), icon: null, text, held: true });
    }
  }

  private addHint(): void {
    const { width, height } = this.scale;
    const keys = this.opened.player
      ? '휠  확대와 축소     끌기  화면 옮기기     M 또는 Esc  닫기'
      : '휠  확대와 축소     끌기  화면 옮기기     땅 클릭  순간이동     #번호 클릭  장면 건너뛰기     M 또는 Esc  닫기';
    const hint = this.text(keys, MAP_VIEW.hintSize);
    hint.setOrigin(0.5, 1).setPosition(width / 2, height - 10 * this.unit).setDepth(30);
  }

  /** 오른쪽 위의 범례. 색 하나에 이름 하나다. */
  private addLegend(): void {
    const rows: [number, string, 'line' | 'dot'][] = this.opened.player
      ? [
          [C.tori, '토리', 'dot'],
          [C.lockedDoor, '닫힌 문', 'line'],
          [C.thorn, '가시덤불', 'line'],
          [C.lift, '리프트', 'line'],
        ]
      : [
      [C.terrain, '충돌 선', 'line'],
      [C.temporary, '임시 땅', 'line'],
      [C.lift, '리프트', 'line'],
      [C.cut, '끊기는 선', 'line'],
      [C.link, '이어진 곳', 'line'],
      [C.deadEnd, '막힌 끝, 없는 방', 'line'],
      [C.tori, '토리', 'dot'],
      [C.spawn, '시작 자리', 'dot'],
      [C.scene, '장면 입구', 'dot'],
      [C.checkpoint, '저장 지점', 'dot'],
      [C.weapon, '무기 자리', 'dot'],
    ];
    const u = this.unit;
    const g = this.add.graphics().setDepth(30);
    const rowHeight = 20 * u;
    const right = this.scale.width - 12 * u;
    const texts = rows.map(([, label], i) => this.text(label, MAP_VIEW.labelSize).setOrigin(1, 0.5).setPosition(right, 18 * u + i * rowHeight).setDepth(31));
    const widest = Math.max(...texts.map((t) => t.width));
    const swatchX = right - widest - 26 * u;
    g.fillStyle(0x000000, 0.55).fillRoundedRect(swatchX - 10 * u, 6 * u, right - swatchX + 18 * u, rows.length * rowHeight + 4 * u, 6 * u);
    rows.forEach(([color, , kind], i) => {
      const y = 18 * u + i * rowHeight;
      if (kind === 'line') g.lineStyle(MAP_VIEW.lineWidth * u, color).lineBetween(swatchX, y, swatchX + 16 * u, y);
      else g.fillStyle(color).fillCircle(swatchX + 8 * u, y, (MAP_VIEW.markerSize / 2) * u);
    });
  }

  // ---- 그리기 ----

  /** 배율이나 자리가 바뀌면 그림을 옮기고 선과 글자를 다시 그린다 */
  private redraw(): void {
    for (const { image, rect } of this.images) {
      const p = this.toScreen({ x: rect.left, y: rect.top });
      image.setPosition(p.x, p.y).setDisplaySize((rect.right - rect.left) * this.zoom, (rect.bottom - rect.top) * this.zoom);
    }
    for (const { text, at, above, line = 0 } of this.labels) {
      const p = this.toScreen(at);
      text.setOrigin(0, above ? 1 : 0).setPosition(p.x + 4 * this.unit, p.y + (above ? -2 : 4 + line * MAP_VIEW.labelSize * 1.4) * this.unit);
    }
    for (const { at, icon, text, held } of this.weaponMarks) {
      const p = this.toScreen(at);
      if (held) {
        text.setPosition(p.x + (MAP_VIEW.toriDot / 2 + 6) * this.unit, p.y);
        continue;
      }
      const iconHeight = icon ? MAP_VIEW.weaponIcon * this.unit : 0;
      icon?.setPosition(p.x, p.y - 6 * this.unit).setDisplaySize((icon.width / icon.height) * iconHeight, iconHeight);
      text.setPosition(p.x, p.y - iconHeight - 8 * this.unit);
    }
    const g = this.still.clear();
    if (this.opened.player) {
      this.drawPlayerMap(g);
      return;
    }
    for (const entry of this.layout) this.drawRoom(g, entry);
    this.drawMarkers(g);
    this.drawPointer();
  }

  /**
   * 플레이어 지도. 다녀간 그림의 테두리, 본 적 있는 문 가운데 아직 닫힌 것과 가시덤불 가운데 아직 타지 않은 것, 토리.
   * 문과 덤불은 세로 막대로 그린다(폭은 MAP_VIEW.player.markWidth). 열린 문과 탄 덤불은 지운다.
   */
  private drawPlayerMap(g: Phaser.GameObjects.Graphics): void {
    const u = this.unit;
    const marks: readonly string[] = this.opened.player?.marks ?? [];
    const { opened } = this.opened;
    for (const entry of this.layout) {
      for (const b of entry.room.backdrops ?? []) {
        if (!this.shows(b.file)) continue;
        const a = this.toScreen(toSheet(entry, b));
        g.lineStyle(MAP_VIEW.frameWidth * u, C.frame, 0.8).strokeRect(a.x, a.y, b.width * this.zoom, b.height * this.zoom);
      }
      const bar = (at: Point, height: number, color: number): void => {
        const top = this.toScreen(toSheet(entry, { x: at.x, y: at.y - height }));
        const w = MAP_VIEW.player.markWidth * u;
        const h = Math.max(height * this.zoom, w);
        g.fillStyle(0x000000).fillRect(top.x - w / 2 - u, top.y - u, w + 2 * u, h + 2 * u);
        g.fillStyle(color).fillRect(top.x - w / 2, top.y, w, h);
      };
      for (const { id, door } of entry.room.talkers) {
        if (door && marks.includes(id) && !opened.includes(id)) bar(door, door.height, C.lockedDoor);
      }
      for (const door of entry.room.keyDoors ?? []) {
        if (marks.includes(door.id) && !opened.includes(door.id)) bar(door, door.height, C.lockedDoor);
      }
      for (const wall of entry.room.vineWalls ?? []) {
        // 무기로만 여는 문은 그 무기의 색으로 그린다(가시덤불은 예전 색 그대로)
        const key = wallKey(wall);
        const color = key === 'heavy' ? C.thorn : key ? WEAPON_DEFAULTS[key === 'hidden' ? 'weaponHidden' : 'weaponCutter'].color : null;
        if (color !== null && marks.includes(wall.id) && !opened.includes(wall.id)) bar(wall, wall.height, color);
      }
      // 리프트는 오르내리는 길이 걸친 그림 가운데 하나라도 다녀갔으면 그린다
      for (const lift of entry.room.lifts ?? []) {
        const x = (lift.left + lift.right) / 2;
        const seen = (entry.room.backdrops ?? []).some(
          (b) => this.shows(b.file) && x >= b.x && x <= b.x + b.width && [lift.low, lift.high].some((y) => y >= b.y && y <= b.y + b.height),
        );
        if (seen) this.drawLift(g, entry, lift);
      }
    }
    const here = this.layout.find((e) => e.room.number === this.opened.current.room);
    if (here) {
      const p = this.toScreen(toSheet(here, this.opened.current.torso));
      const r = (MAP_VIEW.toriDot / 2) * u;
      g.fillStyle(0x000000).fillCircle(p.x, p.y, r + 2 * u);
      g.fillStyle(C.tori).fillCircle(p.x, p.y, r);
    }
  }

  private drawRoom(g: Phaser.GameObjects.Graphics, entry: SheetRoom): void {
    const u = this.unit;
    const { room } = entry;
    const rect = (r: Rect, color: number, alpha = 1): void => {
      const a = this.toScreen({ x: r.left, y: r.top });
      const b = this.toScreen({ x: r.right, y: r.bottom });
      g.lineStyle(MAP_VIEW.frameWidth * u, color, alpha).strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    };
    rect(sheetRect(entry), C.roomFrame, 0.6);
    for (const b of room.backdrops ?? []) {
      const p = toSheet(entry, b);
      rect({ left: p.x, top: p.y, right: p.x + b.width, bottom: p.y + b.height }, C.frame, 0.8);
    }
    // 충돌 선(땅과 벽). 임시로 놓은 땅은 다른 색이다.
    for (const { points, look } of room.terrain) {
      g.lineStyle(MAP_VIEW.lineWidth * u, look === 'temporary' ? C.temporary : C.terrain);
      g.beginPath();
      points.forEach((point, i) => {
        const p = this.toScreen(toSheet(entry, point));
        if (i === 0) g.moveTo(p.x, p.y);
        else g.lineTo(p.x, p.y);
      });
      g.closePath();
      g.strokePath();
    }
    for (const lift of room.lifts ?? []) this.drawLift(g, entry, lift);
    // 끊기는 선과 그 너머로 이어지는 곳, 막힌 끝
    for (const cut of room.sceneCuts ?? []) {
      const a = this.toScreen(toSheet(entry, { x: cut.x, y: cut.top }));
      const b = this.toScreen(toSheet(entry, { x: cut.x, y: cut.bottom }));
      g.lineStyle(MAP_VIEW.lineWidth * u, C.cut).lineBetween(a.x, a.y, b.x, b.y);
    }
    const { links, deadEnds } = cutLinks(room, this.opened.body, MAP_VIEW.cutProbe);
    const lift = (p: Point): Point => this.toScreen(toSheet(entry, { x: p.x, y: p.y - 0.4 }));
    for (const { from, to } of links) this.arrow(g, lift(from), lift(to), C.link, true);
    for (const { cut, at } of deadEnds) {
      const from = lift(at);
      const to = lift({ x: cut.x, y: at.y });
      this.arrow(g, from, to, C.deadEnd, false);
      g.lineStyle(MAP_VIEW.lineWidth * 2 * u, C.deadEnd).lineBetween(to.x, to.y - 8 * u, to.x, to.y + 8 * u);
    }
    // 다음 방으로 가는 출구. 아직 없는 방이면 막힌 끝의 색이다.
    for (const exit of room.exits ?? []) {
      const target = findRoom(exit.to);
      const box = toSheet(entry, { x: exit.x - exit.width / 2, y: exit.y - exit.height });
      rect({ left: box.x, top: box.y, right: box.x + exit.width, bottom: box.y + exit.height }, target ? C.link : C.deadEnd);
      const targetEntry = target && this.layout.find((e) => e.room === target);
      if (targetEntry) {
        const from = this.toScreen(toSheet(entry, { x: exit.x, y: exit.y - exit.height / 2 }));
        const to = this.toScreen(toSheet(targetEntry, exit.arrive ?? target.spawn));
        this.arrow(g, from, to, C.link, false);
      }
    }
  }

  /** 리프트(새 계획 7.4). 오르내리는 길은 가는 세로선, 두 멈추는 자리는 판 폭의 가로 막대다. 지금 판이 있는 자리는 따로 그리지 않는다. */
  private drawLift(g: Phaser.GameObjects.Graphics, entry: SheetRoom, lift: LiftData): void {
    const u = this.unit;
    const x = (lift.left + lift.right) / 2;
    const a = this.toScreen(toSheet(entry, { x, y: lift.high }));
    const b = this.toScreen(toSheet(entry, { x, y: lift.low }));
    g.lineStyle(MAP_VIEW.lineWidth * u, C.lift, 0.7).lineBetween(a.x, a.y, b.x, b.y);
    for (const y of [lift.high, lift.low]) {
      const l = this.toScreen(toSheet(entry, { x: lift.left, y }));
      const r = this.toScreen(toSheet(entry, { x: lift.right, y }));
      g.lineStyle(MAP_VIEW.lineWidth * 2 * u, C.lift).lineBetween(l.x, l.y, r.x, r.y);
    }
  }

  /** 토리, 시작 자리, 장면마다 들어서는 자리. 저장 지점은 색이 다르고 저장하는 네모를 함께 그리며, 지금의 회귀 지점은 속을 채운다. */
  private drawMarkers(g: Phaser.GameObjects.Graphics): void {
    const u = this.unit;
    const size = (MAP_VIEW.markerSize / 2) * u;
    for (const entry of this.layout) {
      const spawn = this.toScreen(toSheet(entry, entry.room.spawn));
      g.fillStyle(0x000000).fillRect(spawn.x - size - u, spawn.y - size - u, 2 * size + 2 * u, 2 * size + 2 * u);
      g.fillStyle(C.spawn).fillRect(spawn.x - size, spawn.y - size, 2 * size, 2 * size);
      for (const { number, entry: stand, save } of entry.room.scenes ?? []) {
        const p = this.toScreen(toSheet(entry, stand));
        const current = this.opened.checkpoint.room === entry.room.number && this.opened.checkpoint.scene === number;
        const diamond = [p.x, p.y - size * 1.3, p.x + size * 1.3, p.y, p.x, p.y + size * 1.3, p.x - size * 1.3, p.y];
        if (save) {
          const a = this.toScreen(toSheet(entry, save));
          g.lineStyle(1 * u, C.checkpoint, 0.7).strokeRect(a.x, a.y, save.width * this.zoom, save.height * this.zoom);
        }
        g.lineStyle(MAP_VIEW.lineWidth * u, save ? C.checkpoint : C.scene);
        g.beginPath();
        g.moveTo(diamond[0], diamond[1]);
        for (let i = 2; i < diamond.length; i += 2) g.lineTo(diamond[i], diamond[i + 1]);
        g.closePath();
        if (current) g.fillStyle(C.checkpoint).fillPath();
        g.strokePath();
      }
    }
    for (const { at, held } of this.weaponMarks) {
      if (held) continue;
      const p = this.toScreen(at);
      g.fillStyle(0x000000).fillCircle(p.x, p.y, size + u);
      g.fillStyle(C.weapon).fillCircle(p.x, p.y, size);
    }
    const here = this.layout.find((e) => e.room.number === this.opened.current.room);
    if (here) {
      const p = this.toScreen(toSheet(here, this.opened.current.torso));
      const r = (MAP_VIEW.toriDot / 2) * u;
      g.fillStyle(0x000000).fillCircle(p.x, p.y, r + 2 * u);
      g.fillStyle(C.tori).fillCircle(p.x, p.y, r);
    }
  }

  /** 화살표. both면 양쪽 끝에 머리를 단다. */
  private arrow(g: Phaser.GameObjects.Graphics, a: Point, b: Point, color: number, both: boolean): void {
    const u = this.unit;
    g.lineStyle(MAP_VIEW.lineWidth * u, color).lineBetween(a.x, a.y, b.x, b.y);
    const head = (tip: Point, tail: Point): void => {
      const length = Math.hypot(tip.x - tail.x, tip.y - tail.y);
      if (length < 1e-6) return;
      const [ux, uy] = [(tip.x - tail.x) / length, (tip.y - tail.y) / length];
      const s = MAP_VIEW.arrowHead * u;
      g.fillStyle(color).fillTriangle(tip.x, tip.y, tip.x - ux * s - uy * s * 0.6, tip.y - uy * s + ux * s * 0.6, tip.x - ux * s + uy * s * 0.6, tip.y - uy * s - ux * s * 0.6);
    };
    head(b, a);
    if (both) head(a, b);
  }

  /**
   * 마우스가 가리키는 자리의 맵 식별자와 좌표, 토리가 놓일 자리의 미리 보기.
   * 좌표는 주소의 at과 같게, 맵 그림 안이면 그 그림의 왼쪽 위에서 재고 그림 밖이면 방의 좌표로 보여 준다(rooms/mapSheet.ts의 addressAt).
   */
  private drawPointer(): void {
    const g = this.moving.clear();
    if (!this.pointer || this.opened.player) {
      this.readout.setText('');
      return;
    }
    const scene = this.sceneLabelAt(this.pointer);
    if (scene) {
      this.readout.setText(`#${scene.number}   장면으로 건너뛰기`);
      return;
    }
    const hit = roomAt(this.layout, this.toSheetPoint(this.pointer.x, this.pointer.y));
    if (!hit) {
      this.readout.setText('맵 밖');
      return;
    }
    const { entry, local } = hit;
    const at = addressAt(entry.room, local);
    this.readout.setText(`${at.picture ?? roomName(entry.room)}   x ${fixed2(at.x)} m   y ${fixed2(at.y)} m`);
    const spot = standSpot(entry.room, local, this.opened.body);
    if (!spot) return;
    const u = this.unit;
    const p = this.toScreen(toSheet(entry, spot));
    // 몸이 차지하는 자리를 옅게, 발밑 가운데를 점으로 보여 준다
    const [w, h] = [this.opened.body.width * this.zoom, (this.opened.body.height - MAP_VIEW.stand.headroom) * this.zoom];
    g.lineStyle(1 * u, C.preview, 0.7).strokeRect(p.x - w / 2, p.y - h, w, h);
    g.lineStyle(1 * u, C.preview, 0.5).lineBetween(this.pointer.x, this.pointer.y, p.x, p.y);
    const r = (MAP_VIEW.previewDot / 2) * u;
    g.fillStyle(0x000000).fillCircle(p.x, p.y, r + 2 * u);
    g.fillStyle(C.preview).fillCircle(p.x, p.y, r);
  }

  // ---- 마우스 ----

  private onWheel(pointer: Phaser.Input.Pointer, dy: number): void {
    if (dy === 0) return;
    const anchor = this.toSheetPoint(pointer.x, pointer.y);
    const next = this.zoom * (dy < 0 ? MAP_VIEW.wheelStep : 1 / MAP_VIEW.wheelStep);
    this.zoom = Math.min(this.maxZoom, Math.max(this.minZoom, next));
    // 마우스가 가리키던 자리가 그대로 마우스 밑에 남게 한다
    this.origin = { x: anchor.x - pointer.x / this.zoom, y: anchor.y - pointer.y / this.zoom };
    this.pointer = { x: pointer.x, y: pointer.y };
    this.redraw();
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (pointer.button !== 0) return;
    this.press = { x: pointer.x, y: pointer.y, origin: { ...this.origin }, dragging: false };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    this.pointer = { x: pointer.x, y: pointer.y };
    const { press } = this;
    if (press && pointer.isDown) {
      const moved = Math.hypot(pointer.x - press.x, pointer.y - press.y);
      if (moved > MAP_VIEW.dragThreshold * this.unit) press.dragging = true;
      if (press.dragging) {
        this.origin = { x: press.origin.x - (pointer.x - press.x) / this.zoom, y: press.origin.y - (pointer.y - press.y) / this.zoom };
        this.redraw();
        return;
      }
    }
    this.drawPointer();
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    const { press } = this;
    this.press = null;
    if (!press || press.dragging || pointer.button !== 0 || this.opened.player) return;
    const scene = this.sceneLabelAt(pointer);
    if (scene) {
      this.keepRoom = scene.room;
      this.opened.skipToScene(scene.room, scene.number);
      return;
    }
    const hit = roomAt(this.layout, this.toSheetPoint(pointer.x, pointer.y));
    if (!hit) {
      this.opened.notify('맵 밖은 갈 수 없습니다.');
      return;
    }
    const spot = standSpot(hit.entry.room, hit.local, this.opened.body);
    if (!spot) {
      this.opened.notify('설 땅이 없는 자리입니다.');
      return;
    }
    this.keepRoom = hit.entry.room.number;
    this.opened.teleport(hit.entry.room.number, spot);
  }

  /** 화면의 한 점에 있는 장면 번호 이름표. 누르기 쉽게 글자 둘레를 조금 넓혀 잰다. */
  private sceneLabelAt({ x, y }: Point): { room: number; number: number } | null {
    const pad = MAP_VIEW.sceneLabelPad * this.unit;
    for (const { text, scene } of this.labels) {
      if (!scene) continue;
      const b = text.getBounds();
      if (x >= b.left - pad && x <= b.right + pad && y >= b.top - pad && y <= b.bottom + pad) return scene;
    }
    return null;
  }

  /**
   * 닫을 때. 토리가 있을(순간이동하면 옮겨 갈) 방이 쓰지 않는 그림은 메모리에서 지운다. 그 방의 그림과 토리 앞에 그리는 조각은
   * RoomScene이 쓰고 있어 남긴다. 마우스 리스너는 Phaser가 장면을 멈출 때 지운다.
   */
  private cleanUp(): void {
    for (const { image } of this.images) image.destroy();
    this.images = [];
    const keep = findRoom(this.keepRoom);
    if (keep) releaseUnusedBackdrops(this, keep);
  }
}
