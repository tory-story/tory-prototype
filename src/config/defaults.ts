import { CATERPILLAR_DEFAULTS, CATERPILLAR_LABELS, CATERPILLAR_META } from './caterpillars';
import type { CaterpillarGroups } from './caterpillars';
import { OPPONENT_DEFAULTS, OPPONENT_LABELS, OPPONENT_META } from './opponents';
import type { OpponentGroups } from './opponents';
import { WEAPON_DEFAULTS, WEAPON_LABELS, WEAPON_META } from './weapons';
import type { WeaponGroups } from './weapons';

/**
 * 모든 수치의 기본값. 기획이 정하지 않은 값은 전부 자리값이다.
 * 새 수치를 넣으면 DEFAULTS와 PARAM_META에 함께 적는다. PARAM_META의 이름과 범위가 튜닝 패널에 그대로 나온다.
 * 이름은 게임에서 무엇이 바뀌는지로 짓는다('Hz', '감쇠비' 대신 '따라가는 빠르기 (Hz)', '출렁임 줄이기'). 폴더의 자리는 config/panelLayout.ts가 정한다.
 */

// ---- 실행 중에 바꾸지 않는 값 ----

/** 물리 고정 스텝(초) */
export const FIXED_DT = 1 / 60;
/** 1미터당 픽셀(자리값). 물리와 화면을 잇는 상수는 이것 하나다. 물리도 화면처럼 y가 아래로 커진다. */
export const PPM = 100;
/** 화면 크기(픽셀, 자리값). 창이 16:9일 때의 크기이고, 비율이 다른 창에서는 ui/viewFit.ts가 옆이나 위를 더 보여 준다 */
export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
/**
 * 게임 화면이 창을 채우는 범위(ui/viewFit.ts, 2026-12-15). 비율(가로 ÷ 세로)이 이 범위 밖인 창에서만 둘레가 빈다.
 * maxHeight는 화면 높이의 끝(픽셀)이다. 720일 때 화면 위 끝은 바닥에서 6.2m, 760이면 6.6m 위다. 첫 전투 동안 리프트를 감춰 두는 자리가
 * 바닥에서 7.0m 위부터라(rooms/giSection.ts의 FAR_WEST_LIFT.heldAt, 판의 아랫면), 화면이 흔들려도 보이지 않게 이보다 높이지 않는다.
 * maxAspect를 2.7보다 키우면 타이틀의 "press to start"가 잘린다(tests/title.test.ts). 모두 자리값이다.
 */
export const VIEW_FIT = { minAspect: 4 / 3, maxAspect: 2.4, maxHeight: 760 };
/** 도를 라디안으로 */
export const DEG = Math.PI / 180;

// ---- 튜닝 패널에서 바꾸는 값 ----

/** 결투 상대의 묶음(foe1 등)은 config/opponents.ts에, 무기의 묶음(weapon 등)은 config/weapons.ts에, 애벌레의 묶음은 config/caterpillars.ts에 있다 */
export interface GameConfig extends OpponentGroups, WeaponGroups, CaterpillarGroups {
  move: {
    maxSpeed: number;
    instant: boolean;
    accel: number;
    decel: number;
    airControl: number;
    turnSeconds: number;
  };
  jump: {
    height: number;
    riseSeconds: number;
    fallGravity: number;
    maxFallSpeed: number;
    groundLockSeconds: number;
    coyoteSeconds: number;
    bufferSeconds: number;
  };
  dash: {
    unlockRewinds: number;
    distance: number;
    seconds: number;
    riseShare: number;
    fallShare: number;
    cooldownSeconds: number;
    airDashes: number;
    airArc: boolean;
    stretch: number;
    tiltDeg: number;
    passFoes: boolean;
  };
  pose: {
    slopeFollow: number;
    slopeSmoothSeconds: number;
    maxSlopeDeg: number;
    tiltHz: number;
    tiltDamping: number;
    leanDegPerAccel: number;
    airPitchDeg: number;
    leanMaxDeg: number;
    stepHz: number;
    landDip: number;
    dipHz: number;
    dipDamping: number;
    headHz: number;
    headDamping: number;
    headResponse: number;
    nodDeg: number;
    headAirDeg: number;
    headMaxDeg: number;
    headLandDeg: number;
    walkBob: number;
    walkRockDeg: number;
    walkArchDeg: number;
    walkFull: number;
    headKeep: number;
    headKeepY: number;
    attackHz: number;
    attackReleaseHz: number;
    attackDamping: number;
  };
  torso: {
    length: number;
    thickness: number;
    clearance: number;
    footprint: number;
    stepHeight: number;
    probeSpread: number;
    probeReach: number;
    dropSeconds: number;
    mass: number;
  };
  head: {
    radius: number;
    neckX: number;
    neckY: number;
    forward: number;
    up: number;
    reach: number;
  };
  legs: {
    frontX: number;
    hindX: number;
    hipY: number;
    upper: number;
    lower: number;
    hindLower: number;
    frontLead: number;
    hindTrail: number;
    thickness: number;
    stride: number;
    stepSeconds: number;
    lift: number;
    dutySlow: number;
    dutyFast: number;
    restSpread: number;
    sprawl: number;
    halfWidth: number;
    pelvisDeg: number;
    airPedal: number;
  };
  tail: {
    baseLinks: number;
    sections: number;
    linksPerSection: number;
    tipSectionLinks: number;
    linkLength: number;
    hipX: number;
    hipY: number;
    jointLimitDeg: number;
    rootUpDeg: number;
    rootDownDeg: number;
    restDownDeg: number;
    restCurlDeg: number;
    swayDeg: number;
    swayHz: number;
    swayLag: number;
    rootHz: number;
    tipHz: number;
    followDamping: number;
    followResponse: number;
    maxSpinDeg: number;
    walkRaiseDeg: number;
    walkWaveDeg: number;
    walkWaveLag: number;
    walkWaveRate: number;
    dragDeg: number;
    bendMaxDeg: number;
    loose: number;
  };
  mouse: {
    relative: boolean;
    sensitivity: number;
  };
  auto: {
    attackSpeed: number;
    lashSpeed: number;
    lashHoldSeconds: number;
    strikePower: number;
    lungeScale: number;
    attackSteer: number;
    bufferSeconds: number;
    againSeconds: number;
    leaveSeconds: number;
    hitStopSeconds: number;
    hitStopMin: number;
    hitStopMax: number;
    heavyHitFrom: number;
    reachFactor: number;
    behindPenalty: number;
    switchMargin: number;
    carryBack: number;
    carryUp: number;
  };
  hit: {
    minSpeed: number;
    power: number;
    maxLaunch: number;
    lift: number;
    pushMass: number;
    cooldownSeconds: number;
    minTailLength: number;
  };
  fang: {
    front: number;
    back: number;
    top: number;
    bottom: number;
    strength: number;
    push: number;
  };
  cut: {
    holdSeconds: number;
    rewindSeconds: number;
    irisSeconds: number;
    crisisSlow: number;
    crisisEaseSeconds: number;
    vignette: number;
    sightStart: number;
    sightEnd: number;
    spareFirstDown: boolean;
    fadeSeconds: number;
    darkSeconds: number;
    wakeSeconds: number;
    blinks: number;
    peek: number;
    wakeAfterOpening: boolean;
    needGauge: boolean;
  };
  recall: {
    enabled: boolean;
    nearSeconds: number;
    middleSeconds: number;
    farSeconds: number;
    oncePerGhost: boolean;
    chooseSeconds: number;
    firstWaits: boolean;
    leadSeconds: number;
    slow: number;
    lockSeconds: number;
    previewSeconds: number;
    returnSeconds: number;
    safeSeconds: number;
    easeSeconds: number;
    downSeconds: number;
    zoom: number;
    tickVolume: number;
  };
  talk: {
    talkRange: number;
    talkHeight: number;
    talkBelow: number;
    lineHoldSeconds: number;
    /** 한 번 들은 대화를 회귀한 뒤에도 처음부터 다시 띄울지 */
    repeatLines: boolean;
  };
  duel: {
    toriHealth: number;
    /** 첫 전투에서 토리의 체력 상한에 곱한다. 보스전에는 곱하지 않는다 */
    firstFightHealth: number;
    regenPerSecond: number;
    startSeconds: number;
    wallHeight: number;
    damagePerSpeed: number;
    maxDamage: number;
    strikePush: number;
    maxPush: number;
    strikeCooldownSeconds: number;
    hurtStaggerSeconds: number;
    hurtInvulnSeconds: number;
    finishFreezeSeconds: number;
    finishSlow: number;
    finishSlowSeconds: number;
    finishEaseSeconds: number;
    downSeconds: number;
    struggleKeys: boolean;
    struggleMouse: boolean;
    struggleOneKey: boolean;
    struggleHoldSeconds: number;
    struggleMash: boolean;
    strugglePerInput: number;
    struggleDecay: number;
    struggleGraceSeconds: number;
    struggleMouseMin: number;
    struggleTwistDeg: number;
    struggleWiggleDeg: number;
    struggleWiggleSeconds: number;
    downRollDeg: number;
    scoreboard: boolean;
  };
  /** 토리가 맞는 순간 보이는 것(sim/hurt.ts) */
  hurt: {
    smallShare: number;
    bigShare: number;
    freezeSmall: number;
    freezeBig: number;
    whiteSeconds: number;
    tiltDeg: number;
    tremble: number;
    smallLook: number;
    recoverSeconds: number;
    blinkSeconds: number;
    blinkAlpha: number;
    shakeSeconds: number;
    shakeSmall: number;
    shakeBig: number;
    edgeSeconds: number;
    edgeSmall: number;
    edgeBig: number;
  };
  scripted: {
    warnSeconds: number;
    aimSpeed: number;
    fallAccel: number;
    forceFirst: boolean;
    foeBacksOff: boolean;
    pinCount: boolean;
    repinCuts: boolean;
    retrySeconds: number;
    pinSeconds: number;
    lingerSeconds: number;
  };
  hazard: {
    trapSeconds: number;
    trapAttackCut: number;
    trapReach: number;
    hitPush: number;
    hitLift: number;
    returnSeconds: number;
    flashSeconds: number;
    trapStirAhead: number;
    trapStirShake: number;
    vineSway: number;
    vineSwayHz: number;
    boulders: boolean;
    boulderWarnSeconds: number;
    boulderWarnShake: number;
    boulderRollShake: number;
    boulderStartShake: number;
    boulderHitShare: number;
    rockStartShake: number;
    rockAhead: number;
    startShakeSeconds: number;
  };
  road: {
    health: number;
    guardDamage: number;
    boulderDamageShare: number;
    rockDamage: number;
    vineDamage: number;
    pitDamage: number;
    pitSafeMargin: number;
    cutWhenDown: boolean;
  };
  bridge: {
    rewindOnFall: boolean;
    keepGauge: boolean;
    sceneSeconds: number;
    darkSeconds: number;
    crumbleDelaySeconds: number;
    pieceGravity: number;
    shake: number;
  };
  crisis: {
    enabled: boolean;
    warnBelow: number;
    dangerBelow: number;
    foeWornBelow: number;
    foeBrokenBelow: number;
  };
  tailGauge: {
    smallGuard: number;
    bigGuard: number;
    firstFight: number;
    boss: number;
    crate: number;
    scarecrow: number;
    /** 첫 전투 상대와 보스는 한 타로 깎은 체력의 몫(최대 체력이 1)에 이 값을 곱한 만큼도 찬다. 위의 값과 견줘 큰 쪽을 쓴다. 0이면 맞힌 횟수로만 찬다 */
    byDamage: number;
  };
  scarecrow: {
    swayDeg: number;
    swayHz: number;
    swayDamping: number;
    reach: number;
  };
  soul: {
    perMote: number;
    minMotes: number;
    maxMotes: number;
    burstSpeed: number;
    lingerSeconds: number;
    accel: number;
    maxSpeed: number;
    steer: number;
    catchRadius: number;
    fadeSeconds: number;
  };
  key: {
    pickupRange: number;
    pickupHeight: number;
    openRange: number;
    dropUp: number;
    dropGravity: number;
    dropBounce: number;
    dropSide: number;
  };
  lift: {
    speed: number;
    easeSeconds: number;
    departSeconds: number;
    wonDepartSeconds: number;
    callReach: number;
  };
  guard: {
    noticeRange: number;
    windupSeconds: number;
    shoveReach: number;
    shovePush: number;
    shoveLift: number;
    recoverSeconds: number;
    flashSeconds: number;
    armor: boolean;
    blockPush: number;
    blockFlashSeconds: number;
    blockStrength: number;
    sendBack: boolean;
    healOnReturn: boolean;
    mercySeconds: number;
    recoilDistance: number;
    recoilSeconds: number;
    staggerSeconds: number;
    wakeSeconds: number;
  };
  foeShield: {
    sight: number;
    walkSpeed: number;
    chaseSpeed: number;
    pauseSeconds: number;
    keepGap: number;
    turnSeconds: number;
    armorPoints: number;
    cooldownSeconds: number;
  };
  foeCharge: {
    sight: number;
    walkSpeed: number;
    pauseSeconds: number;
    chargeRange: number;
    minRange: number;
    windupSeconds: number;
    chargeSpeed: number;
    chargeDistance: number;
    recoverSeconds: number;
    cooldownSeconds: number;
    push: number;
    lift: number;
  };
  foeLeap: {
    sight: number;
    walkSpeed: number;
    pauseSeconds: number;
    nearDistance: number;
    farDistance: number;
    windupSeconds: number;
    airSeconds: number;
    leapHeight: number;
    maxLeap: number;
    hurtFrom: number;
    recoverSeconds: number;
    cooldownSeconds: number;
    push: number;
    lift: number;
  };
  foeSpit: {
    sight: number;
    walkSpeed: number;
    backSpeed: number;
    pauseSeconds: number;
    nearDistance: number;
    farDistance: number;
    windupSeconds: number;
    spitSpeed: number;
    spitRange: number;
    spitHeight: number;
    spitRadius: number;
    recoverSeconds: number;
    cooldownSeconds: number;
    push: number;
    lift: number;
  };
  launcher: {
    intervalSeconds: number;
    windupSeconds: number;
    bindSeconds: number;
    health: number;
    bodyWidth: number;
    bindWidth: number;
    bodyHeight: number;
  };
  breakable: {
    flashSeconds: number;
    crateReach: number;
  };
  hint: {
    enabled: boolean;
    range: number;
    waitSeconds: number;
    weaponLift: number;
    swapSeconds: number;
    dashShowAhead: number;
    dashStopAhead: number;
    dashStopSeconds: number;
  };
  ground: {
    friction: number;
    slipperyAccel: number;
    slipperyDecel: number;
  };
  props: {
    density: number;
    friction: number;
    restitution: number;
  };
  camera: {
    followSeconds: number;
    followSecondsY: number;
    lookAhead: number;
    lookSeconds: number;
    offsetY: number;
    anchorX: number;
    confine: boolean;
    confineMinWidth: number;
    holdInAir: boolean;
    airTopMargin: number;
    airBottomMargin: number;
    arenaFixed: boolean;
    arenaFloor: number;
  };
  /** 보스전 결투장에 들어서는 연출(sim/arenaEntrance.ts). 시간은 초이고, 관중 소리는 소리 설정의 크기에 곱하는 비율(0~1)이다. */
  entrance: {
    fadeOutSeconds: number;
    passageSeconds: number;
    fadeInSeconds: number;
    walkSeconds: number;
    walkPace: number;
    quickOutSeconds: number;
    quickPassageSeconds: number;
    quickInSeconds: number;
    skipSeconds: number;
    /** 접수를 마쳐 결투장 문이 열렸을 때 새어 나오는 관중 소리(0~1) */
    crowdGate: number;
    crowdStart: number;
    crowdPeak: number;
    crowdFight: number;
  };
  sceneChange: {
    fadeOutSeconds: number;
    fadeInSeconds: number;
    margin: number;
  };
  physics: {
    gravity: number;
    solverIterations: number;
    maxStepsPerFrame: number;
  };
  view: {
    interpolate: boolean;
    backdrop: boolean;
    backdropShade: number;
    arenaShade: number;
    pixelSize: number;
  };
  /** 오프닝 뒤 첫 판의 연출(view/introView.ts, ui/introCaption.ts) */
  intro: {
    enabled: boolean;
    zoom: number;
    zoomOutAfter: number;
    zoomOutSeconds: number;
    captionDelay: number;
    captionSeconds: number;
    captionFadeSeconds: number;
    lineSeconds: number;
    lineEvery: number;
    blurSeconds: number;
    blurPx: number;
    swayPx: number;
    swayDegrees: number;
    swayHz: number;
  };
  /** 쓰러져 꼬리를 자른 뒤의 회귀 연출(ui/rewindScene.ts, 2026-12-16 연출 담당) */
  rewindScene: {
    enabled: boolean;
    videoRate: number;
    cutAt: number;
    volume: number;
    flashInSeconds: number;
    flashOutSeconds: number;
    holdSeconds: number;
    blurPx: number;
    swayPx: number;
    swayDegrees: number;
    swayHz: number;
    zoom: number;
    tipBehind: number;
    tipFallShare: number;
    tickVolume: number;
    tickFadeSeconds: number;
    captions: boolean;
    giftAfterSeconds: number;
    giftFadeInSeconds: number;
    giftFadeOutSeconds: number;
  };
  /** #3에 처음 들어설 때 부서진 다리를 비추는 카메라(2026-12-16 연출 담당) */
  bridgeLook: {
    enabled: boolean;
    moveSeconds: number;
    holdSeconds: number;
    carryOver: boolean;
  };
  /** 위층 왼쪽 방의 보라 덤불에 막혔을 때 바닥의 뚜껑 밑에 놓인 독니를 비추는 카메라(2026-12-16) */
  fangLook: {
    enabled: boolean;
    moveSeconds: number;
    holdSeconds: number;
    stillSeconds: number;
    lidDepth: number;
  };
  /** #2의 첫 덩굴에 처음 걸렸을 때의 연출(ui/trapScene.ts, 2026-12-16 연출 담당) */
  trapScene: {
    enabled: boolean;
    zoom: number;
    zoomSeconds: number;
    quakeSeconds: number;
    quakeShake: number;
    panSeconds: number;
    lookZoom: number;
    holdSeconds: number;
    rollMaxSeconds: number;
    backSeconds: number;
    hitRed: number;
    hitRedSeconds: number;
  };
  /** #4의 나루가 기폭 장치를 눌러 문 구조물을 부수는 연출(2026-12-16 연출 담당) */
  naruBomb: {
    enabled: boolean;
    panSeconds: number;
    zoom: number;
    holdSeconds: number;
    backSeconds: number;
    shake: number;
  };
  /** 폐품공장의 분위기(2026-12-16 연출 담당). 연기 소리와 들어설 때 좌우에서 다가오는 안개 */
  factoryMood: {
    steamMinSeconds: number;
    steamMaxSeconds: number;
    fog: boolean;
    fogAlpha: number;
    fogInSeconds: number;
    fogShift: number;
    fogWidth: number;
    fogSink: number;
    /** 첫 전투가 벌어지는 동안 맨 앞의 고철과 풀숲 그림이 보이는 정도(0~1) */
    fightFront: number;
  };
  /** 구역에 들어설 때 뜨는 이름(ui/areaTitle.ts). 다 나타난 뒤 머무는 시간, 화면 위에서 잰 높이(비율), 이름 둘레에 까는 검은 바탕의 짙기(0~1) */
  areaTitle: {
    enabled: boolean;
    seconds: number;
    height: number;
    shade: number;
  };
  /** 마을 바깥길(#1, #2)에 날리는 나뭇잎(art/leafDrift.ts, view/villageLeaves.ts) */
  villageLeaves: {
    enabled: boolean;
    count: number;
    size: number;
    wind: number;
    alpha: number;
    lifeSeconds: number;
    frontCount: number;
    frontSize: number;
  };
  /** 패럴랙스 배경의 먼 층(config/parallax.ts, view/parallax.ts). far1이 가장 멀다. X는 가로, Y는 세로로 카메라를 따라가는 비율이다. */
  parallax: {
    enabled: boolean;
    far1X: number;
    far1Y: number;
    far2X: number;
    far2Y: number;
    far3X: number;
    far3Y: number;
    anchorX: number;
    anchorY: number;
    /** 맨 앞 층(토리와 모든 것보다 앞, 화면 아래에 붙는다)을 보일지, 크기(화면 폭에 맞춘 크기의 배수), 아래로 내리는 몫(화면 높이의 비율) */
    front: boolean;
    frontScale: number;
    frontDrop: number;
  };
  sound: {
    enabled: boolean;
    volume: number;
    moveVolume: number;
    hitVolume: number;
    worldVolume: number;
    musicVolume: number;
    musicDowned: number;
    musicFadeSeconds: number;
    files: boolean;
    pitchJitter: number;
    landFrom: number;
  };
  look: {
    headScale: number;
    legWidth: number;
    tailBase: number;
    tailTaper: number;
    spotSize: number;
    outline: number;
    rim: number;
    detail: number;
    colorBody: number;
    colorUpper: number;
    colorBack: number;
    colorBelly: number;
    colorHead: number;
    colorThroat: number;
    colorFarLeg: number;
    colorTail: number;
    colorOutline: number;
    colorRim: number;
    colorSpot: number;
    colorSpotCore: number;
    colorSpotRim: number;
    colorSpotOff: number;
  };
  frames: {
    enabled: boolean;
    walk: boolean;
    idle: boolean;
    air: boolean;
    attack: boolean;
    downed: boolean;
    pinned: boolean;
    cutTail: boolean;
    cutX1: number;
    cutX2: number;
    cutX3: number;
    fold: boolean;
    fps: number;
    midBoss: boolean;
    naruIdle: boolean;
    naruCenterX: number;
    naruTalk: boolean;
    naruTalkHeight: number;
    naruTalkCenterX: number;
    naruTalkFps: number;
    naruTalkMinSeconds: number;
    naruTalkMaxSeconds: number;
    naruMove: boolean;
    naruMoveCenterX: number;
    naruWalkFps: number;
    naruRunFps: number;
    naruWalkSpeed: number;
    naruRunSpeed: number;
    naruMoveFrom: number;
    naruWalkIn: number;
    naruWalkInSpeed: number;
    naruRunJump: number;
    walkerArt: boolean;
    chargerHeight: number;
    leaperHeight: number;
    walkerCycle: number;
    weaponArt: boolean;
    bushArt: boolean;
    wallBushArt: boolean;
    platformArt: boolean;
    platformArtHeight: number;
    trapBushArt: boolean;
    walkSpeed: number;
    width: number;
    centerX: number;
    levelDeg: number;
    footY1: number;
    footY2: number;
    footY3: number;
    footY4: number;
    slope: boolean;
    backFootX: number;
    frontFootX: number;
    slopeHz: number;
    maxSlopeDeg: number;
    landSeconds: number;
    tiltSeconds: number;
    attack1: boolean;
    attack1AllMoves: boolean;
    attack1Fps: number;
    attack1CenterX: number;
    attack1FootY: number;
    fang: boolean;
    fangFps: number;
  };
}

/** 근거를 적지 않은 값은 모두 자리값이고, PLAN에서 온 값도 자리값이다. 길이는 m, 시간은 초다. */
export const DEFAULTS: GameConfig = {
  move: {
    maxSpeed: 3.6, // m/s. 2026-12-15까지는 4m/s였다. 너무 빠르다는 개발 담당의 지적으로 조금 낮췄다
    // 켜면 이동 키를 누른 스텝에 최고 속도가 되고, 떼면 그 스텝에 서고, 반대 키를 누르면 그 스텝에 방향이 바뀐다. 공중에서도 같다.
    // 팀이 가속도 같은 것은 필요하지 않다고 해서(2026-12-02, PLAN 2.9) 묶음 아(2026-12-03)에서 켰다. 그 말을 이렇게 읽은 것은 계획 세션이고
    // 팀의 답을 기다린다(PLAN 11.4의 20번). 끄면 아래 세 값으로 예전처럼 빨라지고 미끄러진다.
    instant: true,
    accel: 9, // m/s². instant를 끄면 3.6m/s까지 0.4초. 물건과 상대를 몸으로 미는 힘에도 쓴다(torso.mass)
    decel: 7, // m/s². instant를 끄면 3.6m/s에서 약 0.9m 미끄러진다. 맞거나 공격으로 내밀린 속도는 instant여도 이 값으로 줄어든다
    airControl: 0.6, // 공중에서 가속과 감속에 곱한다. instant를 켜면 내밀린 속도가 줄어드는 데만 쓴다
    turnSeconds: 0.25, // 보는 쪽이 바뀐 뒤 몸, 머리, 꼬리가 반대쪽으로 넘어가는 시간. 천천히 출발해 천천히 멈춘다. 예전 0.2초는 같은 빠르기로 넘어갔다
  },
  // 점프의 높이는 디자인 담당 지정이고(PLAN 9.2, 200px), 나머지는 자리값이다. 오를 때의 중력과 처음 속도는 높이와 시간에서 계산한다.
  jump: {
    height: 1.33, // m. 디자인 담당이 정한 점프 높이(200px, 150px이 1m)
    riseSeconds: 0.45, // 꼭대기까지 걸리는 시간. 짧을수록 빠르고 무겁게 뛴다. 중력 9.81이면 0.52초다
    fallGravity: 1.25, // 내려올 때 중력에 곱한다. 1보다 크면 둥둥 뜨지 않고 내려온다(Celeste 등 플랫포머의 관례)
    maxFallSpeed: 12, // m/s
    groundLockSeconds: 0.08, // 뛴 직후 이 시간 동안은 땅에 닿은 것으로 보지 않는다
    coyoteSeconds: 0.1, // PLAN 7.2. 발판 끝에서 떨어진 뒤에도 점프를 받아 주는 시간
    bufferSeconds: 0.1, // PLAN 7.2. 착지 직전에 누른 점프를 기억하는 시간
  },
  // 대시(PLAN 2.7, 10절 묶음 타). 모두 자리값이다. 보는 쪽으로 정해 둔 속도 곡선을 따라 나아간다.
  // 점프와 함께 쓰면 따로 더해진다. 점프는 세로만, 대시는 가로만 바꾸므로 어느 키를 먼저 눌러도 보통 점프의 높이 그대로 대시 거리만큼 더 간다.
  // 2026-12-15까지는 땅의 대시 중이나 직후에 뛰면 높이 1.5m, 거리 7m의 대시 점프가 따로 있었는데, 여기저기 날아다니는 느낌이라 없앴다(known-issues 155번).
  // 본보기: 할로우 나이트와 셀레스트는 공중 대시를 한 번 허용하고 땅에 닿으면 다시 채운다.
  dash: {
    unlockRewinds: 0, // 회귀를 이만큼 한 뒤부터 대시가 된다. 정리는 첫 회귀 뒤였지만 2026-12-14에 처음부터 열었다(PLAN 6.2, 8.2)
    distance: 2.1, // m. 대시 한 번에 가는 거리(315px). 2026-12-15까지는 2.4m였다
    seconds: 0.22, // 대시 한 번의 시간. 계획의 자리값은 0.2초였는데, 돌아서며 대시하면 머리가 한 프레임에 0.123m 꺾여(상한 0.12, tests/motion.test.ts) 늘였다
    riseShare: 0.4, // 대시 시간 가운데 속도가 붙는 몫. 0.2면 머리가 한 프레임에 0.13m 꺾이고, 0이면 한 스텝에 최고 속도가 되어 몸이 튀어 보인다(tests/motion.test.ts)
    fallShare: 0.4, // 대시 시간 가운데 속도가 잦아드는 몫. 가장 빠를 때 약 16m/s다
    cooldownSeconds: 0.5, // 대시를 시작한 뒤 다시 대시할 수 있을 때까지
    // 땅에 닿기 전에 공중에서 할 수 있는 대시 수. 땅에서 대시하다 뛰면 그 대시도 이 점프의 대시로 센다(tori/motion.ts의 launch).
    // 그래야 어느 키를 먼저 눌러도 점프 한 번에 대시가 이만큼만 붙는다
    airDashes: 1,
    // 켜면 공중에서 시작한 대시는 가로만 바꾸고, 세로는 뛰던 곡선 그대로 오르내린다(2026-12-14 팀 회의). 점프한 뒤 대시해도 꼭대기는 보통 점프 높이다.
    // 끄면 2026-12-14 전처럼 공중 대시 동안 떨어지지 않는다(할로우 나이트, 셀레스트)
    airArc: true,
    stretch: 0.12, // 대시하는 동안 그림을 앞뒤로 늘이는 비율. 대시 그림이 올 때까지의 자리표시다
    tiltDeg: 8, // 대시하는 동안 그림을 앞으로 숙이는 각(도). 자리표시다
    // 켜면 대시하는 동안 결투 상대의 공격에 맞지 않고 상대의 몸을 지나간다(PLAN 2.7의 [제안], 11.5). 곧장 달려드는 돌진을 피해
    // 상대가 토리 뒤의 벽에 부딪히게 하려는 것이다. 팀이 정할 때까지 켠 채 둔다. 땅의 덫은 대시로 지나가도 걸린다.
    passFoes: true,
  },
  // 보이는 몸통과 머리의 자세(src/tori/pose.ts). 값마다 목표를 2차 추종(Hz, 감쇠비, 처음 반응)으로 따라간다(PLAN 7.2).
  pose: {
    slopeFollow: 0.7, // 0이면 늘 수평, 1이면 경사와 나란히 선다
    slopeSmoothSeconds: 0.08, // 계단에서 앞뒤 레이캐스트가 모서리를 걸쳐 재는 경사 값이 튀는 것을 고른다
    maxSlopeDeg: 50, // 이보다 가파르면 경사로 보지 않고 오르지도 못한다
    tiltHz: 2.5, // 몸통이 기울기를 따라가는 빠르기
    tiltDamping: 0.7, // 1이면 출렁이지 않는다
    leanDegPerAccel: 0.9, // 가속 1m/s²마다 머리 쪽을 드는 각. 출발하면 들고 멈추면 숙인다
    airPitchDeg: 1.2, // 공중에서 세로 속도 1m/s마다 몸통을 드는 각. 오를 때 들고 내려올 때 숙인다
    leanMaxDeg: 12, // 위 두 값의 상한
    stepHz: 5, // 턱과 계단에서 한 번에 옮겨진 높이를 보이는 몸통이 따라가는 빠르기
    landDip: 0.7, // 착지 속도에 곱해 몸통을 누르는 빠르기. 떨어지던 속도가 한 스텝에 멈추지 않고 눌림으로 이어진다. 1.33m에서 떨어지면 약 8cm 눌린다
    dipHz: 5, // 눌린 몸통이 돌아오는 빠르기
    dipDamping: 0.5, // 작을수록 착지 뒤에 통통 튄다
    headHz: 5, // 머리가 숙이고 드는 빠르기
    headDamping: 0.55,
    headResponse: 0, // 0이면 천천히 출발한다
    nodDeg: 0, // 걸을 때 머리를 끄덕이는 폭. 발을 디딜 때마다 한 번이다. 2026-11-30 밤부터 머리는 눈높이를 지켜(headKeep) 0으로 둔다(예전 3)
    headAirDeg: 2.5, // 공중에서 세로 속도 1m/s마다 머리를 드는 각. 가는 쪽(위나 아래)을 본다
    headMaxDeg: 18, // 위 값의 상한
    headLandDeg: 40, // 착지 속도 1m/s마다 머리를 숙이는 빠르기(도/초)
    // 무겁게 기는 걸음(2026-11-30 밤 사용자가 고름, PLAN 7.2). 걸음 박자(legs)에 맞춰 몸통과 등이 움직인다. 폭은 자리값이다.
    walkBob: 0.025, // 몸통이 오르내리는 폭(m, 위아래 합). 앞뒤 짝이 디딜 때마다(한 걸음에 두 번) 내려간다. 2026-12-02에 몸통 높이를 프레임에 맞춘 비율(0.83배)로 0.03에서 줄였다
    walkRockDeg: 3, // 몸통이 앞뒤로 흔들리는 폭(도, 한쪽). 한 걸음에 한 번
    walkArchDeg: 5, // 등뼈가 솟았다 꺼지는 폭(도, 한쪽). 한 걸음에 한 번. 실제 도마뱀의 등뼈 물결을 옆모습으로 옮긴 것이다
    walkFull: 0.5, // 최고 속도의 이 비율부터 위 세 값을 다 낸다. 그보다 느리면 속도에 비례해 줄인다
    headKeep: 1, // 머리가 몸통의 흔들림과 등의 휨을 되돌리는 비율. 1이면 머리가 늘 같은 각을 본다
    headKeepY: 0.8, // 머리가 걸음에 오르내린 목의 높이를 덜어 내는 비율. 1이면 머리 높이가 걸음에 흔들리지 않는다
    attackHz: 7, // 공격 동작이 시킨 몸통 높이, 기울기, 등 휨, 머리 각을 따라가는 빠르기(src/config/moves.ts)
    // 친 뒤 물러나며 동작을 끊었을 때(auto.leaveSeconds) 그 자세에서 걷는 자세로 돌아오는 빠르기. 위의 7로 풀면 불을 내려친 몸이 한 프레임에 3도 넘게 꺾인다
    attackReleaseHz: 2.5,
    attackDamping: 0.8,
  },
  // 몸 치수는 2026-12-02에 디자인 담당의 걷기 프레임(src/assets/tori/walk-01~04.png)에서 다시 쟀다(docs/art-spec.md의 "몸 치수를 프레임에 맞춘 값").
  // 프레임 그림 1px은 0.00181m(그림 810px이 화면 220px, 150px이 1m)이고, 몸 가운데는 프레임의 x 434(frames.centerX), 땅은 y 394(그때의 frames.footY, 2026-12-04에 장마다 따로 두었다)다.
  // 그 몸 가운데는 뒷다리 바로 앞이라, 어깨와 머리는 앞으로 멀고 엉덩이는 가깝다. 예전 값은 2026-11-30 도마뱀 그림에서 잰 것이다.
  torso: {
    length: 0.5, // 맞는 판정의 몸통 캡슐 길이. 어깨와 엉덩이 가운데(몸 가운데 0.11m 앞)에 놓여, 꼬리가 나오는 엉덩이 뒤(프레임 x 345)에서 가슴 앞(x 630)까지 덮는다. 예전 1
    thickness: 0.25, // 몸통 두께. 프레임의 앞다리와 뒷다리 사이에서 0.24~0.27m(그림 134~147px). 예전 0.3
    clearance: 0.13, // 몸통 아랫면과 바닥 사이. 프레임의 배 높이(그림 72px). 예전 0.15
    // 바닥에 디디는 판정 상자의 앞뒤 길이. 상자는 몸 가운데에 놓여 앞뒤가 같다. 프레임의 발은 앞발 끝(0.41m 앞)에서 뒷발 끝(0.24m 뒤)까지 0.65m라
    // 예전 값을 그대로 둔다. 2026-12-02에 0.5로 줄여 보니 머리(0.71m 앞, 바닥에서 0.425m)가 상자 앞으로 0.46m 튀어나와 44도 폐품 더미와 1.27m 턱을 못 올랐다
    footprint: 0.7,
    stepHeight: 0.25, // 이보다 낮은 턱과 계단은 걸어서 오르고 내린다
    probeSpread: 0.35, // 경사를 잴 때 몸통 중심에서 앞뒤 레이캐스트까지. 디디는 상자의 반(footprint / 2)
    probeReach: 0.3, // 서 있는 높이보다 이만큼 더 아래까지 바닥을 찾는다
    // 아래 방향키와 점프를 함께 누르면 딛고 선 한쪽 발판을 이 시간(초) 동안 지나 내려간다(2026-12-17 연출 담당). 자리값이다
    dropSeconds: 0.25,
    mass: 3, // kg. 물건과 상대를 몸으로 밀 때 이 무게에 move.accel을 곱한 힘으로 민다
  },
  head: {
    radius: 0.12, // 맞는 판정의 머리 반지름. 프레임의 머리(0.35m × 0.23m)와 줄인 코드 그림의 머리(0.27m × 0.21m)를 거의 덮는다. 예전 0.17
    neckX: 0.36, // 몸통 중심에서 목까지 앞쪽 거리. 프레임에서 머리가 몸통에 붙는 자리(x 633). 예전 0.42
    neckY: 0.1, // 몸통 중심에서 목까지 위쪽 거리
    forward: 0.21, // 목에서 머리 중심까지 앞쪽 거리. 머리 중심은 몸 가운데에서 0.57m 앞(프레임의 머리 x 633~825의 가운데쯤)이다. 예전 0.14
    up: 0.07, // 목에서 머리 중심까지 위쪽 거리. 머리 중심이 바닥에서 0.425m(프레임의 머리 위아래 y 100~226의 가운데)다. 예전 0.1
    reach: 0.71, // 몸통 중심에서 주둥이 끝까지. 벽과 상대에 머리가 들어가지 않게 이만큼 앞을 잰다. 프레임의 코끝 x 817~833(평균 0.706m). 예전 0.78
  },
  legs: {
    frontX: 0.28, // 몸통 중심에서 앞다리(어깨)까지. 프레임의 앞다리 위팔 가운데 x 약 590. 예전 0.3
    hindX: 0.06, // 몸통 중심에서 뒷다리(엉덩이)까지. 프레임의 넓적다리 가운데 x 약 400. 예전 0.3
    hipY: 0, // 몸통 중심보다 이만큼 아래에 붙는다(위면 -). 프레임의 어깨와 엉덩이는 몸통 가운데 높이쯤이다. 예전 -0.04
    // 다리 뼈 길이. 어깨와 엉덩이가 바닥에서 0.255m로 낮아져 예전 길이(0.17, 0.235, 0.26)의 0.86배로 줄였다. 아래 보폭(0.2m)이 닿는 가장 짧은 길이다.
    // 프레임의 다리는 굽히지 않은 짧고 굵은 기둥이라 뼈 길이로 맞출 수 없고, 코드 그림의 다리는 무릎을 굽혀 같은 높이에 선다
    upper: 0.15, // 위팔과 넓적다리
    lower: 0.2, // 앞다리의 아래팔
    hindLower: 0.22, // 뒷다리의 정강이
    frontLead: 0.01, // 앞발을 어깨보다 이만큼 앞에 딛는다
    hindTrail: 0.04, // 뒷발을 엉덩이보다 이만큼 뒤에 딛는다. 예전 0.05
    thickness: 0.11,
    stride: 0.2, // 디딜 자리(위의 앞뒤 치우침을 더한 곳)에서 이만큼 앞에 딛고 이만큼 뒤에서 뗀다. 2026-11-30 밤에 0.135에서 늘려 최고 속도의 걸음 박자가 1초에 7.7번에서 5.2번이 됐다(무겁게 기는 걸음, PLAN 7.2).
    // 어깨와 엉덩이는 바닥에서 0.255m 위이고 가까운 쪽 발은 0.015m 더 아래(sprawl)라서, 앞발은 어깨 앞뒤 0.22m, 뒷발은 엉덩이 앞뒤 0.25m까지 닿는다.
    // 보폭에 위의 치우침을 더한 값(앞 0.21, 뒤 0.24)이 이 안에 들어야 디딘 발이 끌리지 않는다(known-issues 36번)
    stepSeconds: 0.1, // 서 있을 때 발을 옮기는 시간
    lift: 0.07, // 발을 옮길 때 드는 높이. 예전 0.1
    dutySlow: 0.64, // 천천히 걸을 때 발이 땅에 있는 비율. 실제 도마뱀의 뒷발 값(Reilly와 DeLancey 1997의 요약)
    dutyFast: 0.52, // 가장 빠를 때의 비율. 출처는 위와 같다. 0.5보다 작으면 네 발이 함께 뜬다
    restSpread: 0.09, // 서 있을 때와 공중에서 두 짝이 앞뒤로 갈리는 거리. 예전 0.12
    sprawl: 0.015, // 다리를 벌린 모습. 가까운 쪽 발은 아래로, 먼 쪽 발은 위로 이만큼 옮긴다
    halfWidth: 0.09, // 골반의 반폭. 아래 각도와 함께 다리 붙는 자리가 흔들리는 폭(약 3cm)을 정한다. 예전 0.12
    pelvisDeg: 20, // 골반이 좌우로 도는 각도. 실제 도마뱀은 16~25도
    airPedal: 1.2, // 공중에서 발을 젓는 빠르기(1초에 몇 번)
  },
  tail: {
    baseLinks: 2, // 자를 수 없는 밑동. 다 잘라도 이만큼은 남는다
    // 꼬리 가시 수이자 꼬리 불빛 수. 디자인 담당의 걷기 프레임에서 등에서 꼬리로 난 가시 셋이 회귀 횟수라서(2026-12-02 팀의 답, 옛 계획 11.4의 14번)
    // 2026-12-04에 넷에서 셋으로 줄였다. 2026-12-14부터 꼬리는 잘려 짧아지지 않고, 가시마다 불빛이 하나씩 켜진다(PLAN 6.2).
    // 처음에는 이만큼 켜져 있고, 한 번에 켜 둘 수 있는 불빛도 이만큼이다. 구간마다 마디 수가 정해진다(src/tori/sections.ts)
    sections: 3,
    linksPerSection: 2, // 맨 끝이 아닌 구간의 마디 수
    // 맨 끝 구간의 마디 수. 프레임의 가시는 밑동 쪽 절반에 몰려 있고 말려 올라간 끝에는 없어서, 맨 끝 구간이 가장 바깥 가시까지 덮게 길게 둔다.
    // 프레임에서 자르는 자리(frames.cutX1~3)로 남는 꼬리와 비율이 맞는 값이다. 밑동 2마디는 엉덩이 그림 속에 숨는다
    tipSectionLinks: 4,
    linkLength: 0.083, // 10마디면 꼬리 전체가 0.83m. 디자인 담당 그림의 꼬리 길이(622px)다(PLAN 7.3의 1.5m에서 줄였다)
    // 몸통 중심에서 밑동까지 뒤쪽 거리. 0이면 밑동이 가운데라 돌아설 때 옮기지 않는다(PLAN 7.2의 나). 예전 0.37.
    // 2026-12-02에 몸을 걷기 프레임에 맞추며 줄였다. 프레임의 꼬리는 코끝에서 약 110px 뒤(몸 가운데에서 약 0.03m 뒤)에서 시작해 말려 올라간다.
    // 코드의 꼬리(0.83m)는 쉬는 자세에서 뒤로 0.8m 곧게 뻗어서, 밑동을 이보다 뒤에 두면 코끝에서 꼬리 끝까지가 프레임의 220px보다 10px 넘게 길어진다.
    // 밑동은 엉덩이 그림 속에 숨는다. 자르지 않은 꼬리의 1타는 몸 가운데 앞 0.98m(코끝보다 약 40px 앞)까지 닿는다(예전 1.33m)
    hipX: 0.02,
    hipY: 0.02, // 몸통 중심보다 이만큼 위에 붙는다
    jointLimitDeg: 35, // PLAN 7.3. 관절 하나가 꺾이는 한계. 넘으면 부드럽게 눌러 둔다
    rootUpDeg: 160, // 밑동이 뒤쪽 수평에서 위로(등 너머로) 도는 한계
    rootDownDeg: 60, // 밑동이 뒤쪽 수평에서 아래로 도는 한계
    // 쉬는 자세는 디자인 담당 그림의 꼬리다(src/tori/drawing.ts의 TAIL_REST_DEG). 두 방식이 같이 쓴다.
    restDownDeg: 18, // 밑동이 뒤쪽 수평에서 내려가는 각
    restCurlDeg: 2, // 관절마다 위로 말리는 각. 꼬리가 바닥에 닿기 전에 수평으로 펴지고 끝이 살짝 들린다
    swayDeg: 2.5, // 쉴 때 관절마다 살랑이는 폭. 걸으면 걸음의 물결로 바뀐다
    swayHz: 0.6,
    swayLag: 0.45, // 관절 하나마다 물결이 늦어지는 각(라디안)
    // 관절마다 목표 각을 2차 추종으로 따라간다. 끝으로 갈수록 느려서 채찍처럼 뒤따른다(PLAN 7.3).
    rootHz: 5, // 밑동 관절이 따라가는 빠르기
    tipHz: 1.8, // 끝 관절이 따라가는 빠르기. 밑동과의 사이는 곱으로 잇는다
    followDamping: 0.55, // 1보다 작으면 멈출 때 끝이 한 번 넘어갔다 돌아온다
    followResponse: 0, // 0이면 천천히 출발한다
    maxSpinDeg: 1500, // 관절 하나가 도는 빠르기의 상한(도/초). 꼬리 끝이 1m 밖에서 돌아도 26m/s를 넘지 않는다
    walkRaiseDeg: 10, // 가장 빨리 걸을 때 밑동을 드는 각
    walkWaveDeg: 6, // 걸을 때 관절마다 흔드는 폭. 걸음 박자에 맞춰 밑동에서 끝으로 S자 물결이 간다. 추종을 거치지 않고 얹어서 그대로 보인다(예전 3.5)
    walkWaveLag: 0.6, // 관절 하나마다 물결이 늦어지는 각(라디안)
    walkWaveRate: 1, // 걸음 하나에 물결이 지나가는 수
    dragDeg: 1.2, // 몸이 움직이는 속도 1m/s마다 관절을 뒤로 휘는 각. 오를 때 처지고 내려올 때 들린다
    bendMaxDeg: 7, // 위 값으로 관절 하나가 휘는 상한
    loose: 0.35, // 조작 방식이 꼬리로 무언가를 노릴 때 위의 물결과 뒤따름을 얹는 비율
  },
  mouse: {
    relative: false, // 켜면 상대 커서(포인터 잠금), 끄면 절대 커서
    sensitivity: 1, // 상대 커서에서 마우스 움직임에 곱한다
  },
  // B 방식. 공격 키를 누르면 src/config/moves.ts의 동작을 재생하고, 잡기 키를 누르는 동안은 잡을 것으로 꼬리를 뻗는다(잡기 키는 뗐다, PLAN 2.9).
  auto: {
    // 공격 동작의 자세는 src/config/moves.ts에 있다(2026-11-30 밤, 몸 돌려 후려치기와 엉덩이 들어 내려찍기). 아래는 동작 전체에 곱하는 값이다.
    attackSpeed: 1, // 공격 동작을 재생하는 빠르기 배율. 1보다 크면 빨리 친다. 능력표의 swingSpeed가 여기에 곱해질 자리다
    // 1타(몸 돌려 후려치기)만 더 빨리 재생하는 배율. 위 배율에 곱한다. 1타 그림도 이 배율로 넘어가 1초에 frames.attack1Fps × 이 값만큼 넘긴다.
    // 1이었는데, 2026-12-09에 1타 그림 여섯 장을 본 팀이 공격을 조금 빠르게 해 달라고 해서 1.2로 올렸다. 그림은 1초에 12장(그린 팀원이
    // 처음에 낸 12장과 8장 가운데 하나)이 되고, 판정은 그대로 5번 장(누르고 약 0.36초)이며, 1타 전체는 0.8초다. 무기 동작은 그대로다
    lashSpeed: 1.2,
    // 1타(몸 돌려 후려치기)에서 웅크린 채 멈췄다가 도는 시간(초, 위 배율들을 곱하기 전). 1타 그림이 1초에 10장일 때 0.1이면 5번 장에서,
    // 0이면 4번 장에서 맞는다. 판정을 5번 장부터로 한 것은 그림을 그린 팀원의 답이고(2026-12-09), 어색하면 4번 장으로 하자고 했다(config/moves.ts의 spinLash)
    lashHoldSeconds: 0.1,
    strikePower: 3.5, // 공격하는 동안 꼬리가 따라가는 빠르기 배율. 클수록 꼬리가 몸을 바짝 따라온다. 끝은 밑동보다 늦어 채찍처럼 휜다
    lungeScale: 1, // 공격하며 칠 쪽으로 내미는 빠르기에 곱한다. 0이면 제자리에서 친다
    attackSteer: 0.3, // 공격하는 동안 이동 입력을 받는 비율. 칠 쪽의 반대로는 치는 구간이 끝날 때까지 움직이지도 돌아서지도 않는다(대시는 된다)
    // 휘두르기를 이어 하거나 빠져나오는 값 셋(2026-12-15 사용자 결정). 누른 키가 버려지고, 친 뒤의 되돌아서는 동작(맨꼬리 0.23초, 독니 0.3초,
    // 불 0.42초)이 끝날 때까지 물러나지 못해 답답하던 것을 고쳤다. 치기 전(맨꼬리 0.33초)은 끊지 못한다. 그래야 누르는 때를 고르는 값이 남는다.
    // 할로우 나이트도 한 번 휘두르는 동안 걷기를 막지 않고, 다음 공격은 그림이 끝나는 때가 아니라 따로 둔 간격으로 막는다.
    bufferSeconds: 0.3, // 아직 휘두를 수 없을 때 누른 공격 키를 이만큼(초) 기억했다가 휘두를 수 있게 되면 친다. 0이면 예전처럼 버린다
    // 치는 구간이 끝난 뒤 다시 휘두를 수 있을 때까지(초). 되돌아서는 동작이 남아 있어도 다음 휘두르기로 끊는다. 바로 끊게 하면 독니가 1초에 1번에서
    // 1.7번으로 빨라진다. 0.2초를 두면 연타가 맨꼬리와 표창은 1.2번에서 1.35번, 독니는 1번에서 1.25번, 불은 0.9번에서 1.05번이 된다(화면 없이 잰 것)
    againSeconds: 0.2,
    leaveSeconds: 0, // 치는 구간이 끝난 뒤 칠 쪽의 반대로 걷거나 대시해 남은 동작을 끊을 수 있을 때까지(초). 다시 휘두르는 때는 위의 값을 그대로 지킨다
    hitStopSeconds: 0.05, // 꼬리가 상대를 맞힌 순간 모두 멈추는 시간(히트스톱). 사쿠라이 마사히로가 설명한 손맛의 무게다
    // 히트스톱은 한 타의 세기에 비례한다(세기 1이 위의 0.05초). 세기는 결투 상대에게는 준 피해를 피해 상한(duel.maxDamage)으로 나눈 값,
    // 경비 몬스터와 덩굴 벽, 나무상자에게는 깎은 체력(맨꼬리 1)이다. 빈틈이 아니라 피해가 줄어든 타는 짧게, 굳은 상대를 친 타는 길게 멈춘다.
    // 사쿠라이 마사히로와 스트리트 파이터 5(약, 중, 강 8, 12, 16프레임)처럼 센 타일수록 오래 멈춘다(2026-12-07). 값은 자리값이다.
    hitStopMin: 0.03,
    hitStopMax: 0.15,
    heavyHitFrom: 1.5, // 세기가 이 이상인 타는 화면을 짧게 흔든다(view의 'heavy-hit')
    reachFactor: 2, // 꼬리 길이의 몇 배 안에 있는 것을 잡으러 가는지
    behindPenalty: 0.8, // 등진 쪽에 있는 것은 이만큼 더 먼 것으로 친다
    switchMargin: 0.3, // 노리던 것보다 이만큼 더 가까워야 바꾼다
    carryBack: 0.1, // 들고 있을 때 꼬리 끝이 몸통 중심보다 뒤로 간 거리
    carryUp: 0.7, // 들고 있을 때 꼬리 끝이 몸통 중심보다 위로 간 거리(등 위 0.5m, PLAN 7.3)
  },
  hit: {
    minSpeed: 4, // m/s. 물건에 대한 마디의 속도가 이보다 빠르면 타격이다
    power: 1, // 타격 때 물건이 마디 속도의 몇 배로 튕기는지
    maxLaunch: 9, // m/s. 튕기는 속도의 상한
    lift: 0.45, // 튕기는 방향에 더하는 위쪽 비율
    pushMass: 1, // kg. 이보다 무거운 물건은 무거운 만큼 덜 튕긴다
    cooldownSeconds: 0.25, // 같은 물건을 다시 칠 때까지
    // 타격 판정에 쓰는 꼬리 길이의 하한(m). 꼬리가 이보다 짧으면 맨 끝 마디의 판정을 꼬리 방향으로 늘여, 가장 짧은 꼬리로도
    // 1타가 맞게 한다(기획서 3절의 회의 메모, PLAN 3.1). 그림은 늘이지 않는다. 0이면 늘이지 않는다.
    // 1타는 꼬리가 머리 위를 넘어 앞으로 내려오는 0.2초 남짓에만 기준 속도(minSpeed)를 넘는다. 짧은 꼬리는 그동안 앞으로 덜 나가서,
    // 하한이 0.664m(8마디)이면 상대가 어디 있어도 맞지 않았고 0.75m이면 코끝까지만 맞았다(2026-12-04 결투 측정, known-issues 59번).
    // 기본값은 자르지 않은 꼬리의 길이(10마디)라서, 자른 꼬리의 1타도 자르기 전과 같은 거리(몸 가운데에서 0.5~0.8m)에서 맞는다.
    // 자를수록 닿는 거리를 줄일지는 기획이 정한다. 그때까지의 자리값이다
    minTailLength: 0.83,
  },
  // 숨은 무기의 독니 공격(config/moves.ts의 fang, 2026-12-10 사용자 결정). 입을 다무는 동안(8번 장) 몸 앞의 이 사각형에 닿은 상대, 경비 몬스터,
  // 나무상자, 덩굴을 한 번 문다. 사각형은 그림(fang-05.png)에서 잰 벌린 입의 자리다. 입 앞 끝이 몸통 가운데에서 약 1.04m, 위턱 끝이 발에서
  // 약 1.2m 위다. 아래 끝을 땅(0)까지 내린 것은 바닥의 나무상자와 작은 경비 몬스터도 물어 길이 막히지 않게 하려는 것이다. 모두 자리값이다.
  fang: {
    front: 1.05, // m. 몸통 가운데에서 무는 쪽으로 판정의 앞 끝까지
    back: 0.4, // m. 몸통 가운데에서 무는 쪽으로 판정의 뒤 끝까지
    top: 1.25, // m. 발에서 판정의 위 끝까지
    bottom: 0, // m. 발에서 판정의 아래 끝까지
    // 한 번 무는 피해를 꼬리로 친 한 타의 상한(duel.maxDamage)의 몇 배로 할지. 1이면 맨꼬리로 세게 친 타와 같고, 여기에 무기의 피해 배율과
    // 빈틈 피해, 독이 붙는다(config/weapons.ts의 weaponHidden). 꼬리의 1타는 언제나 상한에 닿으므로 1이면 예전의 숨은 무기와 피해가 같다
    // 2026-12-17 연출 담당: 근접해 무는 피해를 두 배로 올렸다(1에서 2)
    strength: 2,
    // 문 상대를 밀어내는 빠르기를 꼬리로 친 타의 상한(duel.maxPush)의 몇 배로 할지
    push: 0.6,
  },
  cut: {
    holdSeconds: 1, // 디버그 키 Q를 이만큼 누르고 있으면 자른다(PLAN 7.10)
    rewindSeconds: 2, // 불빛이 꺼진 뒤 회귀할 때까지(PLAN 6.2, 옛 계획 7.4)
    // 꼬리 자르기 연출(10절 3단계, 2026-12-14 개발 담당 결정). 쓰러졌거나 깔렸거나 #2의 첫 절단에 묶인 위기에는 세상이 느려지고
    // 화면 가장자리에 검은 비네트가 걸린다. 자르면 화면이 토리를 가운데로 동그랗게 모이며 깜깜해지고, 깜깜한 동안 왼쪽 위
    // 꼬리 그림이 떨며 불빛 하나가 꺼진다. 그 뒤 예전처럼 눈을 뜬다. 값은 모두 자리값이다.
    irisSeconds: 0.55, // 자른 뒤 화면이 토리 쪽으로 동그랗게 모여 깜깜해질 때까지. 0이면 예전처럼 화면 전체가 어두워진다(fadeSeconds)
    crisisSlow: 0.3, // 위기 동안 세상이 흐르는 빠르기(1이면 그대로, PLAN 6.4). 탈락까지의 시간과 E 누르기는 느려지지 않는다
    crisisEaseSeconds: 0.3, // 위기에 들어서거나 벗어날 때 느려지고 돌아오는 데 걸리는 시간
    // 위기에는 시야가 점점 좁아진다(2026-12-16 개발 담당이 심판 카운트 대신 넣음). 쓰러지면 화면 가장자리가 vignette만큼 검어지고,
    // duel.downSeconds 동안 검은 테두리가 짙어지며 토리 둘레로 다가온다. 시간이 다 되어 탈락하면 완전히 닫힌다
    vignette: 0.5, // 쓰러진 순간 화면 가장자리를 덮는 검은 정도(0이면 시야가 좁아지지 않는다)
    sightStart: 0.95, // 쓰러진 순간 검은 테두리까지의 거리. 화면 대각선의 반에 대한 비율이다
    sightEnd: 2, // 탈락하기 직전 검은 테두리까지의 거리(m). 꼬리 위의 E 키 그림까지는 보여야 한다
    spareFirstDown: true, // 처음 쓰러졌을 때(회귀 0번)는 시간이 다 되어도 탈락하지 않고 자르기를 기다린다(PLAN 6.4)
    // 회귀 연출(2026-12-04 사용자 요청). 불빛이 꺼지고 나서 화면이 어두워지고, 깜깜한 동안 마지막 저장 지점으로 돌아간 뒤
    // 눈을 꿈뻑이며 뜬다. 눈을 다 뜰 때까지 조작을 막는다. 시간과 횟수는 자리값이다.
    fadeSeconds: 0.6, // 회귀하기 이만큼 전부터 어두워진다
    darkSeconds: 0.5, // 회귀한 뒤 깜깜한 채 있는 시간
    wakeSeconds: 2.2, // 눈을 꿈뻑이기 시작해 다 뜰 때까지
    blinks: 2, // 다 뜨기 전에 떴다 감는 횟수. 뜰 때마다 조금씩 더 크게 뜬다
    peek: 0.2, // 마지막으로 떴다 감을 때 뜨는 정도. 1이면 눈꺼풀이 화면 밖까지 걷힌다
    // 오프닝이 되감기로 끝나면 깜깜한 데서 위 시간대로 눈을 뜨며 첫 장면이 열린다(2026-12-15, 회귀 뒤 눈 뜨기와 같은 모습). 자리값이다
    wakeAfterOpening: true,
    // 켜면 자를 때 꼬리 게이지가 비고, 다시 가득 차야 다음 불빛을 쓸 수 있다(PLAN 6.2). 2026-12-16에 연출 담당이 회귀 셋을 늘 다 쓸 수 있게 껐다가,
    // 12-17에 개발 담당이 되돌렸다. 꺼 두면 게이지가 늘 가득 차 있어 무엇을 쳐도 영혼 빛이 날아오지 않는다
    needGauge: true,
  },
  // 잔상을 골라 돌아가는 회귀(2026-12-16 개발 담당, PLAN 6절, sim/recall.ts). 교수님이 지금 회귀에서는 시간을 되돌린다는 느낌이 잘 들지 않는다고 해서
  // 만들었다. 싸움에서 맞으면 쓰러질 공격이 닿기 직전에 세상이 거의 멈추고, 지난 토리의 잔상 셋 가운데 하나를 고르면 토리만 그때의 자리와 체력으로
  // 돌아간다. 거리는 사람처럼 늦고 틀리는 봇으로 쟀다. 10초 전에는 첫 전투에서 체력이 68%, 보스전에서 20% 남아 있었고, 30초 전에는 100%와 54%였다.
  // 트레이서처럼 3초로 줄이면 보스전에서는 10%라 돌아가도 바로 다시 쓰러진다. 나머지는 모두 자리값이다
  recall: {
    enabled: true, // 끄면 싸움에서도 예전 회귀(쓰러진 뒤 E를 꾹 눌러 자르고 저장한 자리에서 눈을 뜬다)를 한다. 길과 끊긴 다리는 늘 예전 회귀다
    nearSeconds: 10,
    middleSeconds: 20,
    farSeconds: 30,
    // 잔상의 거리마다 한 판에 한 번씩만 쓴다. 끄면 언제나 셋 다 고를 수 있는데, 싸우는 동안 체력은 줄기만 하므로 거의 늘 가장 먼 잔상이 정답이 된다
    oncePerGhost: true,
    chooseSeconds: 5, // 고를 시간(실제 시간). 지나면 세상이 다시 흐르고 공격이 그대로 들어온다
    firstWaits: true, // 맨 처음 위기에서는 시간을 재지 않고 고를 때까지 기다린다
    // 쓰러질 공격이 닿기 이만큼 전에 멈춘다. 공격과 토리가 지금 빠르기 그대로 움직인다고 보고 미리 잡는다(sim/foresee.ts). 0이면 닿는 순간에 멈춘다.
    // 늘리면 공격과 토리 사이가 더 벌어진 채 멈추지만, 피할 수 있던 공격에도 멈추는 일이 잦아진다
    leadSeconds: 0.05,
    slow: 0.01, // 고르는 동안 세상이 흐르는 빠르기. 5초 동안 0.05초만큼만 나아가, 코앞까지 온 공격이 남은 시간을 보여 준다
    lockSeconds: 0.4, // 위기가 열리고 이만큼은 키를 받지 않는다. 싸우며 누르고 있던 키로 고르지 않게 한다
    previewSeconds: 0.35, // 밝은 토리가 고른 잔상까지 지나온 길을 달려 보이는 시간
    returnSeconds: 0.9, // 10초 전까지 되감는 시간. 30초 전이면 이것의 1.7배다
    safeSeconds: 1, // 돌아온 뒤 다치지도 덫에 걸리지도 않는 시간
    easeSeconds: 0.4, // 돌아온 뒤 세상이 느리게 흐르다 제 빠르기로 돌아오는 시간
    downSeconds: 2, // 고르지 않았거나 불빛이 없어 쓰러졌을 때 탈락할 때까지. 예전 회귀는 duel.downSeconds를 쓴다
    zoom: 0.88, // 위기에 화면이 물러나는 배율. 싸움터(폭 14~14.4m)가 한 화면에 다 들어와 어느 잔상도 화면 밖에 서지 않는다
    tickVolume: 0.3, // 고르는 동안 째깍거리는 소리의 크기. 시간을 재지 않는 첫 위기에는 나지 않는다
  },
  talk: {
    talkRange: 1.4, // 인물의 발밑에서 토리 몸통 중심까지 가로로 이 안이면 말을 걸 수 있다
    talkHeight: 1.5, // 토리의 몸통 중심이 인물의 발밑보다 위로 이 안이면 말을 걸 수 있다. 위 발판에 있으면 걸지 못한다
    // m. 몸통 중심이 인물의 발밑보다 아래로 이 안이어야 말을 걸 수 있다. 같은 땅에 서면 중심이 발밑보다 0.5m 위이고, 21도 비탈의
    // 아래쪽 1.4m에 서도 0.04m 아래일 뿐이다. #4의 인물이 선 발판(바닥에서 2.3m) 밑에서 뛰어 발판 밑면에 머리가 닿을 때는 0.5m 아래라 걸지 못한다
    talkBelow: 0.3,
    // 초. 대사 한 줄이 뜬 뒤 이만큼 지나야 Space나 Enter로 넘어간다. 그 전에 누른 것은 버린다. 싸우며 점프하려고 누른 Space로
    // 막 뜬 줄을 읽기도 전에 넘기지 않게 하려는 것이다(2026-12-14, 대사를 Space로 넘기게 바꾸며 더함). 자리값이고 팀이 정한 값이 아니다.
    // 대사 상자의 넘김 표시(▼)는 이 시간이 지난 뒤에 뜬다. 0이면 뜨자마자 넘길 수 있다
    lineHoldSeconds: 0.4,
    // 끄면 회귀해서 다시 싸울 때 싸움 전 대사와 2페이즈 대사를 건너뛰고, 인물에게 다시 말을 걸면 짧게 말한다(2026-12-16)
    repeatLines: false,
  },
  duel: {
    toriHealth: 100, // 토리의 체력 상한. 능력표의 maxHealth를 곱한다(PLAN 7.6)
    // 자리값. 천장의 애벌레가 들어오며 첫 전투가 너무 어려워져 올렸다(2026-12-16 개발 담당). 돌진(36)과 내려찍기(34)를 세 번 맞고도 버틴다
    firstFightHealth: 1.2,
    regenPerSecond: 0, // 1초에 저절로 차는 체력. 비교용으로만 둔다(PLAN 7.6)
    startSeconds: 1, // 벽이 닫힌 뒤 상대가 움직이기 시작할 때까지
    wallHeight: 4, // 결투장 벽의 높이. 뛰어도 넘지 못한다
    damagePerSpeed: 2, // 꼬리 타격 피해 = 마디 속도(m/s) × 이 값. 능력표의 whipPower를 곱한다(PLAN 7.6)
    maxDamage: 12, // 꼬리 타격 한 번의 피해 상한. 초속 6m부터 상한이다. B 방식은 11m/s 넘게, A 방식은 4~7m/s로 맞아서 상한이 높으면 B가 두 배 가까이 세다
    strikePush: 0.35, // 맞은 상대가 밀려나는 속도 = 마디 속도 × 이 값 × 상대의 넉백 배율
    maxPush: 5, // m/s
    strikeCooldownSeconds: 0.3, // 같은 상대를 다시 때릴 때까지. 한 번 휘두를 때 여러 마디가 닿아도 한 번만 친다
    hurtStaggerSeconds: 0.3, // 맞은 토리의 이동과 꼬리 입력이 먹지 않는 시간(PLAN 7.6)
    hurtInvulnSeconds: 0.5, // 맞은 토리가 다시 맞지 않는 시간(PLAN 7.6)
    // 보스를 쓰러뜨린 마지막 타. 세상이 잠깐 멈췄다가 느리게 흐르며 보스가 무너지고, 제 빠르기로 돌아온 뒤 대사가 뜬다(2026-12-15).
    // 그 전에는 마지막 타가 다른 타와 똑같이 지나가 이긴 것을 대사가 떠서야 알았다. 실제 시간(초)이고, 멈춤을 0으로 두면 멈추지 않는다
    finishFreezeSeconds: 0.35,
    finishSlow: 0.25,
    finishSlowSeconds: 1,
    finishEaseSeconds: 0.5,
    // 쓰러진 뒤 꼬리를 자르지 않으면 탈락할 때까지(실제 시간, 초). 그동안 시야가 토리 둘레로 좁아진다(cut.sightStart, cut.sightEnd).
    // 2026-12-16까지는 심판이 1부터 10까지 세는 숫자를 띄웠다
    downSeconds: 10,
    struggleKeys: true, // struggleOneKey를 끈 때, 좌우 이동 키를 번갈아 누르면 버둥거린다(2026-11-30 회의의 방식)
    struggleMouse: true, // 마우스를 흔들면 버둥거린다(PLAN 2.2의 [제안])
    // E 키 하나를 연타해 버둥거린다. 정리의 #2에 "꼬리 부분에 E 연타 UI"로 적혀 있다(PLAN 2.2). 2026-12-08까지는 꺼 두고 좌우 키를
    // 번갈아 누르게 했는데, 정리와 다르다는 사용자 지적으로 켰다(known-issues 95번). 끄면 좌우 키를 번갈아 누른다.
    struggleOneKey: true,
    // E를 이만큼 누르고 있으면 고리가 다 차서 자른다. 중간에 떼면 고리가 빈다(PLAN 6.4, 2026-12-14 개발 담당 결정). 자리값이다
    struggleHoldSeconds: 0.8,
    // 켜면 예전처럼 E 연타로도 고리가 차고, 떼어도 바로 비지 않고 천천히 준다(PLAN 6.4의 "연타로 자르는 것도 설정값으로 남긴다")
    struggleMash: false,
    strugglePerInput: 0.08, // 한 번 버둥거릴 때 차는 게이지(가득 차면 1). 13번이면 찬다
    struggleDecay: 0.2, // 가만히 있으면 1초에 주는 게이지
    struggleGraceSeconds: 0.4, // 버둥거린 뒤 게이지가 줄기 시작할 때까지
    struggleMouseMin: 0.15, // m. 마우스가 한쪽으로 이만큼 움직인 뒤 방향이 바뀌어야 한 번으로 센다. 손 떨림은 세지 않는다
    struggleTwistDeg: 10, // 한 번 버둥거릴 때 몸이 비틀리는 정도(도). 첫 입력부터 눈에 보이게 반응한다(PLAN 7.6)
    struggleWiggleDeg: 25, // 한 번 버둥거릴 때 꼬리 관절마다 흔드는 폭
    struggleWiggleSeconds: 0.2, // 한 번 버둥거릴 때 꼬리를 흔드는 시간
    downRollDeg: 180, // 쓰러질 때 밀려난 쪽으로 몸이 도는 각. 180이면 배가 위로 가고, 0이면 엎드린 채 쓰러진다
    // 켜면 디버그 모드(주소의 ?debug=1)가 아닐 때도 싸우는 동안 전광판에 두 참가자의 번호를 띄운다. 디버그 모드에서는 이 값과 상관없이
    // 번호와 체력바를 함께 띄운다(ui/hud.ts의 scoreboardFor). 체력은 화면에 띄우지 않고(PLAN 2.3) 번호는 자리표시라, 체력바 없는 전광판은
    // 있을 이유가 없다고 2026-12-09에 사용자가 정해 껐다. 켜면 팀 회의에서 정한 번호만의 전광판(PLAN 7.6)이 돌아온다
    scoreboard: false,
  },
  // 토리가 맞는 순간(2026-12-16 사용자 지시 "피격감이 너무 없어"). 맞으면 세상이 잠깐 멈추고, 토리가 하얗게 번쩍이며 밀려나는 쪽으로 젖혀져 떨고,
  // 화면이 흔들리며 가장자리가 한 번 붉어진다. 그 뒤 다시 맞지 않는 동안(duel.hurtInvulnSeconds, guard.mercySeconds) 깜빡인다.
  // 한 번에 깎인 체력의 몫이 smallShare 이하면 작은 값(Small), bigShare 이상이면 큰 값(Big)이고 그 사이는 비례한다.
  // 피해, 다시 맞지 않는 시간, 밀려나는 거리는 여기서 바꾸지 않는다. 모두 눈으로 맞춘 자리값이다.
  hurt: {
    smallShare: 0.125, // 길의 여덟 칸 가운데 한 칸
    bigShare: 0.36, // 첫 전투 상대의 돌진
    // 세상이 멈추는 시간(초). 때린 쪽의 멈춤(auto.hitStopSeconds)보다 길어 맞은 것이 더 무겁다. 0이면 멈추지 않는다
    freezeSmall: 0.1,
    freezeBig: 0.17,
    whiteSeconds: 0.07, // 하얗게 칠하는 시간
    tiltDeg: 16, // 밀려나는 쪽으로 젖혀지는 각
    tremble: 0.06, // m. 멈춘 동안 좌우로 떠는 폭. 멈춤이 끝날 때까지 잦아든다
    smallLook: 0.6, // 작은 타에 젖혀지고 떠는 정도(큰 타가 1)
    recoverSeconds: 0.4, // 멈춤이 끝난 뒤 젖혀진 몸이 돌아오는 시간
    blinkSeconds: 0.08, // 다시 맞지 않는 동안 옅은 때와 짙은 때의 길이. 0이면 깜빡이지 않는다
    blinkAlpha: 0.4, // 옅은 때의 투명도
    shakeSeconds: 0.22, // 화면이 흔들리는 시간
    shakeSmall: 0.009, // 화면이 흔들리는 폭(화면 크기에 대한 비율). 2026-12-16 전에는 어떤 타든 0.006이었다
    shakeBig: 0.012,
    edgeSeconds: 0.3, // 화면 가장자리가 붉어졌다 걷히는 시간
    edgeSmall: 0.45, // 붉은 가장자리의 짙기. 체력이 거의 없을 때 계속 떠 있는 붉은 빛(crisis)의 1단계가 0.5다
    edgeBig: 0.75,
  },
  // 결투 상대의 묶음. 튜닝 패널의 자리는 config/panelLayout.ts가 정한다
  ...OPPONENT_DEFAULTS,
  ...CATERPILLAR_DEFAULTS,
  // 대본 사건(PLAN 7.8). 사건마다의 계기와 배치는 방 데이터(rooms.ts의 events)에 있다
  scripted: {
    warnSeconds: 1.2, // 계기가 온 뒤 구조물이 떨어질 때까지 위쪽 인물이 예고하는 시간. 0이면 오류다(예고 없이 동작하지 못한다)
    aimSpeed: 2.5, // m/s. 결투가 시작된 뒤 예고 전까지 구조물이 토리 위로 따라오는 빠르기. 예고가 시작되면 그 자리에 멈춘다
    fallAccel: 30, // m/s². 3.7m 위에서 0.5초 만에 떨어진다
    forceFirst: true, // 회귀 0번에는 반드시 깔린다. 예고와 낙하 동안 토리보다 두 배 빠르게 따라가고, 사건 전에는 두 참가자의 체력이 1 밑으로 내려가지 않는다(PLAN 7.8)
    foeBacksOff: true, // 예고하고 떨어지는 동안 상대가 공격을 멈추고 물러난다. 벽과 상대 사이에 몰려 있어도 비킬 자리가 생긴다
    pinCount: true, // 깔려 있는 동안에도 탈락까지의 시간이 흐른다. 끄면 자를 구간이 있는 한 흐르지 않는다
    repinCuts: true, // 회귀한 뒤 또 깔리면 처음처럼 버둥거려 자른다. 끄면 자르지 않고 마지막 저장 지점으로 돌아가 다시 한다(11.1의 4번)
    retrySeconds: 1.5, // repinCuts를 끈 때, 다시 깔린 뒤 마지막 저장 지점으로 돌아갈 때까지
    pinSeconds: 0.15, // 깔린 몸이 구조물 밑으로 끌려 들어가는 시간
    lingerSeconds: 1, // 빗나간 구조물이 바닥에 남아 있다가 사라질 때까지
  },
  // 길의 위험(PLAN 2.3, 10절 묶음 타). 덫과 바위마다의 자리, 크기, 빠르기는 방 데이터(rooms.ts의 traps, boulders)에 있다. 모두 자리값이다.
  // 덫은 묶기만 하고 길의 체력을 깎지 않는다. 바위는 밀어내고 길의 체력을 깎는다(road.boulderDamageShare). 날아온 덩굴은 깎고 짧게 묶는다(road.vineDamage)
  hazard: {
    trapSeconds: 2.5, // 덩굴 덫에 묶여 움직이지 못하는 시간
    trapAttackCut: 0.4, // 묶인 동안 꼬리 공격을 한 번 누를 때마다 줄어드는 시간
    trapReach: 0.6, // m. 발밑이 덫의 땅에서 위아래로 이 안이어야 걸린다. 덫 위를 뛰어 지나가면 걸리지 않는다
    hitPush: 4, // m/s. 바위에 맞아 밀려나는 가로 속도
    hitLift: 3, // m/s. 바위에 맞아 튀어 오르는 속도
    // 바위나 밀치기(guard.sendBack)에 맞아 밀려난 뒤 안전한 자리에 다시 서기까지. 그동안 입력을 막는다. 화면은 어둡게 하지 않는다(PLAN 6.1)
    returnSeconds: 0.5,
    flashSeconds: 0.6, // 다시 선 토리가 하얗게 번쩍이는 시간. 회귀의 어두워짐과 가르려고 밝게 번쩍인다(PLAN 6.1). 자리값이다
    // 조짐(2026-12-14 팀 회의 "덩굴이 너무 갑자기 나온다, 화면이 흔들린다거나 해서 조짐이 보이게"). 모두 자리값이다.
    // 숨은 덫에 이만큼(m) 다가오면 묶기 전에 땅이 들썩이며 덤불 끝이 떨고 흙이 튄다. 걷는 빠르기(3.6m/s)로 0.7초 앞이다. 0이면 끈다
    trapStirAhead: 2.5,
    trapStirShake: 0.002, // 덫이 들썩이는 동안 화면이 흔들리는 폭(화면 크기에 대한 비율). 작은 타에 맞았을 때(hurt.shakeSmall)보다 훨씬 약하다
    // 덩굴이 바람에 흔들리는 폭과 빠르기(2026-12-16 사용자 지시). 모든 덩굴이 같은 바람을 따르고 토리에게 반응하지 않는다(view/vineSway.ts)
    vineSway: 0.03, // m. 덩굴의 꼭대기가 한쪽으로 흔들리는 폭. 0이면 멈춰 있다
    vineSwayHz: 0.35, // 1초에 흔들리는 번수
    boulders: true, // 끄면 #2의 구르는 바위가 없다. 이지 모드가 끈다(config/easyMode.ts)
    // 바위가 계기를 받고 구르기 전에 제자리에서 흔들리는 시간(초). 그동안 땅이 울리고 화면이 점점 세게 흔들린다. Spelunky의 우상 바위,
    // 슈퍼 마리오의 도넛 블록처럼 무너지기 전에 떨어 알린다. 0이면 바로 구른다
    boulderWarnSeconds: 0.8,
    boulderWarnShake: 0.006, // 바위가 구르기 직전에 화면이 흔들리는 폭(화면 크기에 대한 비율). 흔들리기 시작할 때는 이것의 40%다
    boulderRollShake: 0.002, // 바위가 구르는 동안 화면이 흔들리는 폭. 0이면 구르는 동안에는 흔들지 않는다
    // 구르는 바위(#2)와 떨어지는 바위 조각(보스전 2페이즈, #9)이 움직이기 시작하는 순간 화면이 짧게 한 번 흔들리고 땅이 낮게 울린다
    // (10절 8단계, 2026-12-14 팀 메모). 흔들림의 폭은 화면 크기에 대한 비율이고 0이면 흔들지 않는다. 맞았을 때(0.006)보다 세고,
    // 구조물이 떨어질 때(0.012)보다 약하게 잡은 자리값이다. 바위 조각은 보스전에서 여러 번 떨어져서 바위보다 약하게 둔다.
    boulderStartShake: 0.009,
    // 바위가 맞는 원의 지름을 그림의 지름에 견준 비율. 그림은 크게 두고 판정은 바닥에 붙인 작은 원으로 봐, 스치는 것은 맞지 않는다.
    // 1이면 그림 그대로라 비탈에서 낮게 뜨는 대시 붙인 점프로는 구르는 바위를 넘지 못한다(tests/hazards.test.ts). 자리값이다
    boulderHitShare: 0.55,
    rockStartShake: 0.005,
    // m. 길의 바위 조각(보스 앞 위층 복도)은 토리가 이만큼 다가오면 표시가 깜빡이기 시작한다. 표시(0.7초)와 떨어지는 시간(0.7초) 동안
    // 걷는 토리(3.6m/s)가 5m를 가므로, 표시를 보고도 그대로 걸으면 맞고 멈추거나 대시로 앞질러 지나가면 피한다. 걷는 속도를 바꾸면
    // 함께 고친다(known-issues 155번). 자리값이다
    rockAhead: 5,
    startShakeSeconds: 0.3, // 움직이기 시작할 때의 흔들림이 이어지는 시간(초). 자리값이다
  },
  // 길의 체력(PLAN 2.3, 2026-12-08). 디자인 담당이 길에도 체력을 두어 더 자주 쓰러지게 하자고 했고, 기획 담당이 "경비 몬스터한테는 한 8번
  // 맞으면" 쓰러지게 하자며 값은 디자인 담당과 개발 담당에게 맡겼다(PLAN 11.7). 체력은 화면에 띄우지 않고 붉은 화면(crisis)으로만 알린다.
  // 저장 지점(#2, #7, #9의 입구)을 처음 지날 때와 회귀한 뒤에 다시 꽉 찬다. 첫 전투와 보스전의 체력(duel.toriHealth)은 따로다. 모두 자리값이다.
  road: {
    health: 8, // 길에서 맞아도 되는 횟수. 0이면 길에 체력이 없다(2026-12-07까지의 동작. 묶이거나 밀려나기만 한다)
    guardDamage: 1, // 경비 몬스터의 밀치기에 맞으면 깎이는 양
    // 구르는 바위에 맞으면 깎이는 양. 길의 체력 전체(health)에 견준 비율이라 칸으로 딱 떨어지지 않는다(2026-12-15 팀 회의의
    // "처음에 돌 굴러가서 HP 30퍼 깎이는 거"). 가득 찬 체력에서 세 번까지 버티고 네 번째에 쓰러진다. 맞으면 그 위험 앞의 자리로 돌아간다(PLAN 6.1). 자리값이다
    boulderDamageShare: 0.3,
    // 길에 떨어지는 바위 조각에 맞으면 깎이는 양(새 계획 6.1의 한 칸). 마지막으로 디딘 안전한 자리로 돌아간다. 자리값이다
    rockDamage: 1,
    // 장치가 쏜 덩굴에 맞으면 깎이는 양(보스 앞 위층 복도). 보스의 덩굴은 체력 100에서 14를 깎으므로, 여덟 칸에서 한 칸(12.5%)이 가장 가깝다.
    // 0이면 묶기만 한다(2026-12-16까지의 동작). 자리값이다
    vineDamage: 1,
    // 구덩이에 떨어지면 깎이는 양(PLAN 2.10). 마지막으로 디딘 자리로 돌아간다(할로우 나이트의 가시와 같은 규칙). 자리값이다
    pitDamage: 1,
    // m. 구덩이에서 가로로 이만큼 넘게 떨어진 땅을 디뎌야 마지막으로 디딘 자리로 적는다. 구덩이 끝에 서서 다시 떨어지지 않게 한다
    pitSafeMargin: 0.8,
    // 다 깎여 쓰러지면 첫 전투에서 쓰러졌을 때처럼 시야가 좁아지는 동안 E 연타로 꼬리를 잘라 회귀한다. 시간이 다 되도록 자르지 않으면 빠른 엔딩이다.
    // 끄면 쓰러지자마자 빠른 엔딩으로 간다
    cutWhenDown: true,
  },
  // #3의 끊긴 다리(2026-12-15 개발 담당, 새 계획 6.1과 8.2의 #3). 끊긴 자리에 빠지면 남은 다리가 무너지는 장면을 틀고, 꼬리 게이지가
  // 차 있으면 불빛 하나를 써서 다리 앞에 다시 서고, 덜 찼으면 탈락한다(sim/bridgeFall.ts). 장면은 연출 담당이 만들어 오기 전까지 코드로 그린 자리표시다
  bridge: {
    // 끄면 끊긴 자리도 보통 구덩이처럼 마지막으로 디딘 자리로 돌아가고 길의 체력이 깎인다(road.pitDamage)
    rewindOnFall: true,
    // 켜면 다리에서 회귀할 때 꼬리 게이지를 비우지 않는다(2026-12-15 개발 담당이 켬). 같은 날 밤 연출 담당이 껐다가 12-17에 개발 담당이 되돌렸다.
    // 다리 앞에는 게이지를 채울 것이 없어, 꺼져 있으면 두 번 이어 빠졌을 때 바로 탈락한다
    keepGauge: true,
    // 빠진 뒤 무너지는 장면의 길이(초). 연출 담당의 영상이 오면 영상이 끝날 때까지 기다리므로(ui/cutscene.ts) 이 값은 자리표시의 길이다
    sceneSeconds: 2.8,
    darkSeconds: 0.9, // 장면 끝에서 화면이 검게 닫히는 시간
    crumbleDelaySeconds: 0.3, // 빠지고 나서 남은 다리 조각이 떨어지기 시작할 때까지
    pieceGravity: 14, // m/s². 떨어지는 다리 조각의 무게. 자리값이다
    shake: 0.006, // 다리가 무너질 때 화면이 흔들리는 폭(화면 크기에 대한 비율). 바위에 맞았을 때와 같다
  },
  // 위기 표현(옛 계획 2.3의 [결정]). 토리의 체력 비율이 warnBelow 아래면 화면 가장자리가 붉어지고 dangerBelow 아래면 짙어지며 천천히 뛴다.
  // 길에서는 길의 체력을, 싸움에서는 싸움의 체력을 본다. 2026-12-14부터 체력은 왼쪽 위에 칸으로 보이므로(PLAN 6.3), 붉은 가장자리는
  // 거의 다 깎였을 때의 경고로만 남겼다(길의 여덟 칸에서 둘 남으면 옅게, 하나 남으면 짙게). 상대는 체력 비율이
  // foeWornBelow와 foeBrokenBelow 아래로 내려갈 때마다 몸에 금이 한 단계씩 늘고, 둘째 단계에서는 비틀거린다. 모두 자리값이다.
  crisis: {
    enabled: true,
    warnBelow: 0.3,
    dangerBelow: 0.15,
    foeWornBelow: 2 / 3,
    foeBrokenBelow: 1 / 3,
  },
  // 꼬리 게이지(PLAN 6.2, 2026-12-15 개발 담당 결정). 꼬리 전체가 하나의 그릇이고(게이지 전체가 1), 새 판에는 가득 차 있다.
  // 자르면 비고, 다시 가득 차야 다음 불빛을 쓸 수 있다. 꺼진 불빛은 다시 켜지지 않는다.
  // 공격이 맞을 때마다 맞은 자리에서 영혼 빛이 새어 나와 토리에게 날아가고, 닿을 때 아래 값만큼 찬다(sim/souls.ts).
  // 큰 경비 몬스터는 목도리 방패와 방어구를 두른 제자리 몬스터(sim/guards.ts의 isBigGuard)이고, 나머지(돌진, 뛰어들기, 침,
  // 방어구 없는 제자리)가 작은 경비 몬스터다. 허수아비(#1)는 맞을 때마다 scarecrow만큼 찬다(sim/scarecrow.ts).
  // 방어구에 튕긴 타, 보스가 매달린 줄을 친 타, 독으로 깎인 체력은 세지 않는다. 확률로 주는 것은 없다.
  // 처음 값은 "회귀 뒤 #3에서 #7까지의 상자와 몬스터를 거의 다 치면 한 번 찬다"로 잡았다. #3의 나무상자 더미, 큰 방 아래층과 고리(#4),
  // 등이 달린 방(#5), 위층 왼쪽 방(#7)을 다 치면 맨꼬리 1.46, 무기로 1.29~1.46이 찬다(2026-12-15, tests/soulGauge.test.ts).
  // 첫 전투와 보스는 한 타에 아래 값만큼 차고, 세게 친 타는 깎은 체력의 몫만큼 찬다(byDamage). 상대의 체력을 다 깎을 만큼 치면 어느 무기로든 한 번은 찬다.
  // 2026-12-15 저녁까지는 맞힌 횟수로만 찼다. 독니는 한 번에 49를 깎아 첫 전투를 세 타에 이기는데 게이지는 반밖에 차지 않아, 센 무기를 든 사람일수록
  // 두 번째로 쓰러졌을 때 자르지 못하고 탈락했다(known-issues 150번). 모두 플레이테스트에서 맞출 자리값이다.
  tailGauge: {
    smallGuard: 0.09,
    bigGuard: 0.06,
    firstFight: 0.17,
    boss: 0.1,
    crate: 0.05,
    scarecrow: 0.05,
    byDamage: 1.5,
  },
  // 허수아비(#1). 공격하지 않고 쓰러지지 않는다. 맞으면 맞은 쪽 반대로 크게 휘청였다가 흔들리며 선다. 모두 자리값이다
  scarecrow: {
    swayDeg: 26, // 한 번 맞으면 기우는 각(도). 겹쳐 맞으면 더 기운다(40도까지)
    swayHz: 1.4, // 흔들리는 빠르기(Hz)
    swayDamping: 0.22, // 흔들림이 잦아드는 정도(0이면 계속 흔들리고 1이면 바로 선다)
    reach: 0.15, // m. 꼬리가 닿는 네모를 몸보다 좌우와 위로 넓히는 양
  },
  // 영혼 빛(PLAN 6.2). 맞은 자리에서 새어 나와 잠깐 떠 있다가 토리의 몸통으로 빨려 들어간다. 캐릭터가 아니라 코드가 옮기는 빛이다.
  // 할로우 나이트의 소울, 오리의 영혼 빛 구슬, 세키로의 회생을 본떴다. 게이지가 가득 찼거나 켜진 불빛이 없으면 날아가지 않고
  // 그 자리에서 옅게 떠올라 사라진다. 모두 자리값이다.
  soul: {
    perMote: 0.04, // 빛 한 줄기가 채우는 양. 맞힌 양을 이것으로 나눈 수만큼 줄기가 나온다
    minMotes: 2, // 한 번 맞힐 때 나오는 줄기 수의 하한
    maxMotes: 5, // 상한
    burstSpeed: 2.4, // m/s. 맞은 자리에서 튀어 나오는 빠르기
    lingerSeconds: 0.16, // 튀어 나온 뒤 토리 쪽으로 꺾이기 전까지
    accel: 34, // m/s². 토리 쪽으로 빨라지는 정도
    maxSpeed: 15, // m/s
    steer: 9, // 1/s. 클수록 곧장 토리 쪽으로 꺾인다
    catchRadius: 0.32, // m. 몸통 중심에서 이 안에 들어오면 흡수된다
    fadeSeconds: 0.8, // 날아가지 않는 빛이 떠올라 사라지는 시간
  },
  // 열쇠와 열쇠 문(PLAN 2.4, 10절 묶음 파). 열쇠와 문의 자리는 방 데이터(rooms.ts의 keys, keyDoors)에 있다. 모두 자리값이다.
  key: {
    pickupRange: 0.7, // m. 토리의 몸통 중심이 열쇠에서 가로로 이 안에 오면 얻는다
    pickupHeight: 1.2, // m. 몸통 중심과 열쇠의 발밑 사이의 높이가 이 안이어야 얻는다
    openRange: 1.5, // m. 열쇠를 지닌 토리의 몸통 중심이 문에서 가로로 이 안에 오면 문이 열린다
    // 결투를 이기면 열쇠가 쓰러진 상대의 몸에서 튀어나와 바닥에 떨어진다(2026-12-16 개발 담당). 공중에 떠 있지 않는다
    dropUp: 2.6, // m/s. 튀어 오르는 빠르기
    dropGravity: 18, // m/s². 떨어지며 빨라지는 정도
    dropBounce: 0.3, // 바닥에 닿은 빠르기의 이만큼으로 한 번 되튄다. 0이면 닿은 자리에 그대로 놓인다
    dropSide: 0.5, // m. 놓일 때까지 토리 쪽으로 가는 거리
  },
  // 리프트(새 계획 7.4). 자리와 두 멈추는 높이는 방 데이터(rooms.ts의 lifts)에 있다. 모두 자리값이다.
  // 토리가 올라서면 departSeconds 뒤에 반대쪽 끝으로 가서 멈추고, 리프트가 없는 쪽 끝의 승강장에 토리가 서면 그쪽으로 온다.
  lift: {
    speed: 3, // m/s. 오르내리는 빠르기(새 계획 7.4의 자리값)
    easeSeconds: 0.35, // 출발할 때 빠르기가 붙고 멈출 때 잦아드는 시간. 0이면 한 스텝에 빠르기가 붙고 선다
    departSeconds: 0.4, // 토리가 올라선 뒤 출발할 때까지. 그 사이에 내리면 출발하지 않는다
    wonDepartSeconds: 1.2, // 첫 전투를 이겨 내려온 리프트가, 먼저 그 밑에 와서 기다리던 토리를 태우고 떠날 때까지. 이기자마자 얼떨결에 실려 가지 않게 departSeconds보다 길다(자리값)
    callReach: 1, // m. 판의 양 끝에서 이만큼 바깥까지가 승강장이다. 리프트가 없는 쪽 끝의 이 폭 안, 판과 같은 높이에 서면 리프트가 온다
  },
  // 경비 몬스터(PLAN 2.3, 10절 묶음 거). 자리, 몸의 크기, 체력, 막는 높이는 방 데이터(rooms.ts의 guards)에 있다. 모두 자리값이다.
  // 토리의 체력은 깎지 않는다. 토리가 앞에 오면 예고하고, 예고가 끝날 때 아직 가까이 있으면 밀쳐 낸다. 밀친 뒤에는 잠깐 쉰다.
  guard: {
    noticeRange: 1.6, // m. 토리의 몸통 중심이 몬스터의 앞면에서 이 안에 오면 밀칠 예고를 시작한다
    // 밀치기 예고. 주황색으로 깜빡이며 뒤로 젖힌다. 0.6초였는데, 붙어서 꼬리를 휘두르던 토리는 휘두르는 동안 뒤로 물러날 수 없어
    // 반응이 0.3초 늦으면 피할 수 없었다(2026-12-07 측정). 밀치기에 맞으면 입구로 가게 하면서(sendBack) 늘렸다
    windupSeconds: 0.8,
    // m. 예고가 끝날 때 토리의 몸통 중심이 앞면에서 이 안에 있으면 밀려난다. 1.9였는데, 1(#5)의 앞은 긴 발판 끝까지 2.1m라 물러날 자리가
    // 0.2m뿐이었다. 예고를 시작하는 거리보다 짧게 두어, 예고를 보고 한 걸음 물러나면 헛치게 했다(2026-12-07)
    shoveReach: 1.3,
    // m/s. 밀려나는 가로 속도. 2.5와 1.5면 서 있던 토리가 약 1.1m 밀려난다. 1(#5)의 앞은 긴 발판 끝까지 2.1m라, 5와 2.5(약 2.7m)로는 떨어졌다
    shovePush: 2.5,
    shoveLift: 1.5, // m/s. 밀려나며 튀어 오르는 속도
    // 밀친 뒤 다시 예고할 수 있을 때까지. 이때 다가가 치면 된다. 1.2였는데, 2026-12-09에 1타가 누르고 0.42초에 맞게 되며(예전 0.2초,
    // 그림의 5번 장) 쉬는 틈에 들어가 0.25초마다 누르던 대로 치면 마지막 1타가 예고까지 이어져 밀쳐 났다. 늦어진 만큼 늘려
    // 맨꼬리로 1은 7.0초, 2는 3.9초에 밀쳐 나지 않고 쓰러진다(tests/guards.test.ts)
    recoverSeconds: 1.4,
    flashSeconds: 0.15, // 맞았을 때 하얗게 번쩍이는 시간
    // 방어구([제안], 2026-12-07 사용자 지적 "적이 다 무력하다"). 켜면 밀친 뒤 쉬는 동안(recoverSeconds)만 꼬리가 들어가고, 그 밖에는
    // 꼬리가 튕겨 나며 토리가 조금 밀려난다. 끄기 전에는 다가가 공격만 연타해도 1은 3.5~5.6초, 2는 1.9~2.5초에 쓰러졌다.
    // 켜면 예고(주황 깜빡임)를 보고 물러났다가 쉬는 틈에 들어가 친다. 끄면 묶음 거의 동작(언제든 맞는다)이다.
    // 켠 뒤로는 연타하면 1.6초 만에 밀쳐 나 입구로 가고, 예고를 보고 물러났다가 쉬는 틈에 치면 다섯 무기 모두 밀쳐 나지 않고
    // 1은 4~8초, 2는 2~4초에 쓰러졌다(2026-12-07 측정, tests/guards.test.ts).
    armor: true,
    blockPush: 2, // m/s. 꼬리가 튕겨 날 때 토리가 몬스터 반대쪽으로 밀려나는 가로 속도. 서 있던 토리가 약 0.3m 밀린다(2026-12-07 측정)
    blockFlashSeconds: 0.12, // 튕길 때 몬스터가 회색으로 번쩍이는 시간
    blockStrength: 0.6, // 튕길 때의 히트스톱 세기(auto.hitStopSeconds에 곱한다. 최소값보다 짧으면 최소값)
    // 켜면 밀치기에 맞을 때 그 장면(방 데이터 guards의 scene)의 입구로 돌아간다. 끄면 밀려나기만 하고 길의 체력이 깎인다.
    // 2026-12-07에 [제안]으로 켰는데, 어두워졌다가 입구에 서는 것이 꼬리를 자르지 않은 자동 회귀처럼 보여서 2026-12-12에 사용자가 껐다
    // (known-issues 109번). 끈 채로 공격만 연타하면 1은 8.6~13.1초, 2는 4.4~6.7초에 쓰러지고 길의 체력을 2~6칸 잃는다.
    // 예고를 보고 물러났다가 쉬는 틈에 치면 1은 6.3~8.7초, 2는 3.7~4.1초라, 맞으면서 치는 쪽이 느리고 비싸다(83번).
    sendBack: false,
    healOnReturn: false, // 켜면 입구로 돌아갈 때 몬스터의 체력도 다시 꽉 찬다. 끄면 깎인 채 남는다
    // 토리가 몬스터의 공격에 맞은 뒤 다시 맞을 수 있을 때까지(초). 여럿이 한꺼번에 쳐도 한 번만 다친다(할로우 나이트의 맞은 뒤 무적 시간)
    mercySeconds: 0.8,
    // 작은 몬스터(돌진, 뛰어들기, 침)는 맞으면 이만큼(m) 이 시간(초) 동안 뒤로 밀리고, 예고하던 중이면 예고가 끊겨 staggerSeconds 동안 쉰다.
    // 먼저 치면 공격이 나가지 않는다. 할로우 나이트의 작은 적이 손톱에 맞아 뒤로 밀리는 것을 본떴다
    recoilDistance: 0.35,
    recoilSeconds: 0.12,
    staggerSeconds: 0.35,
    // 먼저 만난 몬스터가 쓰러져 그 뒤의 몬스터가 토리를 알아본 뒤(방 데이터의 after), 처음 예고하기까지 쉬는 시간(초). 자리값이다.
    wakeSeconds: 0.8,
  },
  // 방패 몬스터(2026-12-15, #5의 경비 몬스터 1과 #7의 경비 몬스터 2). 큰 목도리도마뱀이 펼친 목도리로 앞을 막는다. 밀치기의 예고, 닿는 거리,
  // 쉬는 시간은 guard의 값을 쓴다. 자리, 몸의 크기, 체력, 오가는 구역은 방 데이터(rooms.ts의 guards)에 있다. 모두 자리값이다.
  foeShield: {
    sight: 5, // m. 몸 가운데에서 이 안에 토리가 같은 높이로 오면 돌아서서 다가간다
    walkSpeed: 0.6, // m/s. 토리를 보지 못하는 동안 구역을 오가는 빠르기
    chaseSpeed: 1.0, // m/s. 토리에게 다가가는 빠르기. 토리가 걷는 빠르기보다 느려 물러나면 떨어진다
    pauseSeconds: 1.2, // 구역 끝에서 멈춰 서 있다가 돌아서는 시간
    keepGap: 1.0, // m. 앞면과 토리의 몸통 중심 사이가 이만큼이 될 때까지 다가간다. guard.noticeRange 안이라 다가가면 예고한다
    turnSeconds: 0.6, // 토리가 등 뒤로 가면 이 시간 뒤에 돌아선다. 그 사이에 등을 치면 목도리에 막히지 않는다
    // 목도리(갑옷)의 칸. 앞에서 친 꼬리가 튕길 때마다 한 칸 깎이고 다 깎이면 깨져 어디서든 맞는다. 하데스의 갑옷 막대를 본떴다.
    // 체력(#5와 #7 모두 3)과 더해 맨꼬리로 앞에서만 쳐도 5번에 쓰러진다. 3칸에 체력 4였을 때는 7번이 들어 작은 몬스터(2번)의 세 배가 넘었다
    // (2026-12-15 측정. 할로우 나이트의 길 몬스터는 2~3번, 큰 몬스터도 그 두 배 안팎이다)
    armorPoints: 2,
    // 밀친 뒤 쉬기가 끝나고 다시 예고할 수 있을 때까지(초). 이동안 앞에서 목도리를 쳐도 밀쳐지지 않는다. 없을 때는 쉬기가 끝나자마자 앞에 선 토리에게
    // 예고해, 목도리를 치려고 누른 꼬리(약 1초)가 끝나기 전에 예고(0.8초)가 끝나 목도리를 칠 때마다 밀쳐 났다(2026-12-15 측정, 조심스러운 봇도 세 번).
    // 데드 셀의 방패병이 밀치기 뒤 느리게 돌아서는 틈을 본떴다
    cooldownSeconds: 1.2,
  },
  // 돌진 몬스터(2026-12-15). 낮고 긴 도마뱀이 걸어 다니다 토리가 보이면 땅을 긁으며 예고하고 일직선으로 달려든다. 몸이 낮아 뛰어넘는다.
  // 대시하는 동안에는 지나간다. 모두 자리값이다.
  foeCharge: {
    sight: 5.5, // m. 이 안에 토리가 같은 높이로 오면 돌아서서 다가간다
    walkSpeed: 0.9, // m/s. 걸어 다니는 빠르기
    pauseSeconds: 0.8, // 구역 끝에서 멈춰 서 있는 시간
    chargeRange: 4, // m. 몸 가운데와 토리 사이가 이 안이면 예고한다
    minRange: 1.5, // m. 토리가 이보다 가까우면 예고하지 않고 돌아서서 걸어 물러난다(등을 보인다)
    windupSeconds: 0.55, // 땅을 긁는 예고. 주황으로 깜빡인다
    chargeSpeed: 7, // m/s. 달려드는 빠르기
    chargeDistance: 4.5, // m. 한 번에 달려드는 거리. 구역 끝에 닿으면 거기서 멈춘다
    recoverSeconds: 1.0, // 달려든 뒤 멈춰 헐떡이는 시간. 이때 친다
    cooldownSeconds: 0.6, // 헐떡인 뒤 다시 예고할 수 있을 때까지
    push: 3, // m/s. 부딪힌 토리가 밀려나는 가로 속도
    lift: 2, // m/s. 부딪힌 토리가 튀어 오르는 속도
  },
  // 뛰어들기 몬스터(2026-12-15). 뒷다리가 큰 도마뱀이 거리를 재다가 웅크려 예고하고, 예고가 끝날 때 토리가 선 자리로 뛰어든다.
  // 예고를 보고 비켜서면 빈 땅에 내려 잠깐 굳는다. 모두 자리값이다.
  foeLeap: {
    sight: 5.5, // m
    walkSpeed: 1.1, // m/s. 걷고 거리를 재는 빠르기
    pauseSeconds: 0.8,
    nearDistance: 1.6, // m. 토리가 이보다 가까우면 물러서며 거리를 잰다
    farDistance: 3.4, // m. 이보다 멀면 다가간다. 그 사이에서 예고한다
    windupSeconds: 0.6, // 웅크리는 예고. 주황으로 깜빡인다
    airSeconds: 0.6, // 뛰어 내리기까지
    leapHeight: 1.2, // m. 뛰는 높이
    maxLeap: 3.6, // m. 한 번에 뛰는 가장 먼 거리
    hurtFrom: 0.4, // 뛴 시간 가운데 이 비율이 지난 뒤(내려오는 동안)에만 몸에 닿으면 다친다
    recoverSeconds: 0.9, // 내린 뒤 굳어 있는 시간. 이때 친다
    cooldownSeconds: 0.8,
    push: 2.5,
    lift: 2,
  },
  // 침 몬스터(2026-12-15). 목주머니가 달린 작은 도마뱀(아놀도마뱀)이 다가가면 뒷걸음질하고, 멀리서 목주머니를 부풀려 예고한 뒤
  // 낮게 침을 뱉는다. 침은 뛰어넘거나 꼬리로 쳐서 터뜨린다. 체력은 방 데이터에 있다(다른 작은 몬스터처럼 2). 모두 자리값이다.
  foeSpit: {
    sight: 6, // m
    walkSpeed: 0.8, // m/s. 걷는 빠르기
    backSpeed: 1.4, // m/s. 뒷걸음질하는 빠르기. 토리가 걷는 빠르기보다 느려 따라잡힌다
    pauseSeconds: 0.8,
    nearDistance: 2.8, // m. 토리가 이보다 가까우면 뒷걸음질한다. 구역 끝에 몰리면 그 자리에서 뱉는다
    farDistance: 5.5, // m. 이보다 멀면 다가간다
    windupSeconds: 0.65, // 목주머니를 부풀리는 예고. 주황으로 깜빡인다
    spitSpeed: 5, // m/s. 침이 날아가는 빠르기
    spitRange: 6.5, // m. 침이 날아가다 사라지는 거리
    spitHeight: 0.35, // m. 땅에서 침의 가운데까지. 토리의 몸통 높이라 서 있으면 맞고 뛰면 넘는다
    spitRadius: 0.13, // m. 침의 반지름(맞는 범위)
    recoverSeconds: 0.5, // 뱉은 뒤 서 있는 시간
    cooldownSeconds: 1.6, // 다음 침까지
    push: 2,
    lift: 1.5,
  },
  // 저절로 덩굴을 쏘는 장치(PLAN 2.3, 10절 묶음 너). 장치마다의 자리, 쏘는 쪽, 날아가는 거리는 방 데이터(rooms.ts의 launchers)에 있다.
  // 덩굴의 빠르기, 길이, 굵기, 높이, 맞아서 묶이는 시간은 보스의 덩굴(bossVine)을 그대로 읽는다. 보스 앞에서 같은 덩굴을 미리 겪게 하려는
  // 것이라(새 계획 8.2) 따로 두지 않는다. 맞으면 길의 체력이 깎인다(road.vineDamage). 모두 자리값이다.
  launcher: {
    intervalSeconds: 2.5, // 한 번 쏜 뒤 다음에 쏠 때까지. 토리가 그 장면에 들어서면 이만큼 지나 처음 쏜다
    windupSeconds: 0.75, // 쏘기 전의 예고. 보스의 덩굴 쏘기(bossShot)와 같은 시간이다. 장치가 주황으로 깜빡이고 덩굴이 날아갈 줄에 점선이 뜬다
    bindSeconds: 1.5, // 장치의 몸에 닿아 묶이는 시간. 덫(2.5초)처럼 꼬리 공격을 누를 때마다 hazard.trapAttackCut만큼 빨리 풀린다. 다치지는 않지만, 묶인 동안 장치가 쏘면 맞는다
    health: 3, // 맨꼬리로 세 번 치면 시든다. 맞을 때마다 감긴 덩굴이 한 층씩 벗겨져 남은 수가 보인다. 본보기는 세 번 맞는 요시 시리즈의 뻐끔플라워다(2026-12-16)
    bodyWidth: 0.75, // m. 꼬리, 불, 표창에 맞는 폭. 보이는 덩굴 더미의 폭보다 조금 넓다
    bindWidth: 0.4, // m. 토리의 몸통 가운데가 이 폭 안에 들어오면 묶인다(길의 덫과 같은 폭). 한 번 칠 때마다 토리가 0.14m씩 앞으로 나가므로, 맞는 폭보다 좁아야 붙어서 치다가 묶이지 않는다
    bodyHeight: 0.75, // m. 발이 이보다 높으면 뛰어넘은 것이다. 보통 점프(1.33m)로 넘는다
  },
  // 꼬리로 쳐서 부수거나 여는 것(PLAN 2.7, 10절 묶음 너). 나무상자와 덩굴 벽의 자리, 크기, 덩굴 벽의 체력은 방 데이터(rooms.ts의 crates, vineWalls)에 있다.
  breakable: {
    flashSeconds: 0.2, // 덩굴 벽이 맞았을 때 흔들리며 밝아지는 시간
    // m. 나무상자가 맞는 네모를 상자보다 좌우와 위로 이만큼 넓힌다. 꼬리 공격은 코끝에서 약 0.1m 앞까지만 닿아서(디자인 담당의 공격 범위
    // 30px), 0이면 상자에 코를 0.13m만 띄우고 눌러도 빗나갔다. 처음 꼬리 공격을 해 보는 자리라 반 걸음 앞에서 눌러도 부서지게 한다.
    // 싸우는 상대와 덩굴 벽의 판정은 그대로다. 자리값이다
    crateReach: 0.4,
  },
  // 조작 안내(PLAN 2.5, sim/hints.ts). 글 없이 키 그림만, 그 조작을 처음 사용해야 하는 자리에서 띄운다. 어느 인물과 상자, 어느 덫인지는
  // 방 데이터(rooms.ts의 lessons)에 있다. 정리가 적은 것은 #1의 꼬리 공격 안내와 나무상자, #2에서 회귀한 뒤 토리가 멈춰 서고 대시와
  // 점프가 열리는 것이다. 그것을 키 그림으로 알리는 것과, 멈추는 자리와 시간은 [제안]이고 자리값이다.
  hint: {
    enabled: true, // 끄면 키 그림을 띄우지 않고 멈춰 서지도 않는다
    range: 3, // m. 쳐 볼 나무상자와 허수아비(#1)에 이만큼 가까이 오면 공격 키가 뜬다
    waitSeconds: 4, // #1의 처음 자리에서 걷지 않거나 돌담 앞에서 넘지 않고 이만큼 머물면 걷기나 점프 키가 뜬다. 자리값이다
    weaponLift: 0.55, // m. 주울 수 있는 무기가 놓인 자리에서 이만큼 위에 키 그림을 띄운다. 떠 있는 무기와 그 둘레의 고리(0.52m)보다 위다
    // 보스에게 맞지 않는 무기가 막혔을 때, 맞는 무기를 지니고 있으면 그 무기를 쓰는 키를 토리 위에 이만큼 다시 띄운다. 0이면 띄우지 않는다
    swapSeconds: 1.8,
    dashShowAhead: 2.2, // m. 덫 왼쪽 끝의 이만큼 앞에서부터 점프와 대시 키가 토리의 머리 위에 뜬다. 멈추는 자리보다 1.1m 앞이다
    // m. 덫 왼쪽 끝의 이만큼 앞에 닿으면 멈춰 선다. 토리의 머리가 덩굴에 거의 닿는 자리다. #2의 눕은 덩굴은 여기서 오른쪽 키를 누른 채
    // 점프와 대시를 어느 순서로 눌러도(대시가 먼저면 0.1초 안에 점프) 넘고, 보통 점프로는 어디서 뛰어도 걸린다
    // (rooms/giSection.ts의 TRAP_2_WIDTH, tests/hints.test.ts). 1.3m보다 멀면 점프에 대시를 붙여도 덩굴 끝에 닿지 못한다
    dashStopAhead: 1.1,
    // 멈춰 서는 시간. 누르고 있던 방향 키로는 나아가지 않고, 대시나 점프를 누르거나 방향 키를 뗐다가 다시 누르면 바로 풀린다.
    // 키 그림을 처음 보고 두 키를 찾아 누를 시간이다. 0이면 멈추지 않는다
    dashStopSeconds: 1.2,
  },
  // 무기의 묶음. 튜닝 패널의 자리는 config/panelLayout.ts가 정한다
  ...WEAPON_DEFAULTS,
  ground: {
    friction: 0.8, // 물건과 꼬리가 바닥에 닿을 때의 마찰. 토리의 이동에는 쓰지 않는다
    slipperyAccel: 0.2, // PLAN 7.2. 미끄러운 바닥에서 가속에 곱한다
    slipperyDecel: 0.2, // PLAN 7.2. 미끄러운 바닥에서 감속에 곱한다
  },
  props: {
    density: 4, // kg/m². 0.3m 상자가 0.36kg, 0.8m 상자가 2.6kg
    friction: 0.6,
    restitution: 0.1,
  },
  camera: {
    followSeconds: 0.12, // 0에 가까울수록 바로 따라간다
    followSecondsY: 0.35,
    lookAhead: 0.8, // 가는 쪽을 이만큼 더 보여 준다
    lookSeconds: 0.5, // 돌아섰을 때 보여 주는 쪽이 넘어가는 시간
    // 토리보다 이만큼 위를 화면 가운데에 둔다. 바닥 선이 화면 아래에서 1.0m에 온다(PLAN 9.1, 디자인 담당 지정 150px).
    // 카메라는 보이는 몸통 가운데를 따라가므로, 화면 높이의 절반(3.6m)에서 1.0m와 서 있는 높이(몸통 가운데에서 바닥까지, 0.255m)를 뺀 값이다.
    // 화면 높이나 몸통의 두께, 배 높이를 바꾸면 이 값도 다시 셈한다. tests/camera.test.ts가 1.0m를 지킨다.
    // 2026-12-05까지는 2.195였고 바닥 선이 1.15m에 왔다. 2026-11-30에 서 있는 높이 0.45m로 2.15를 정했는데, 그 뒤 몸을 고쳐 서 있는 높이가
    // 0.3m, 0.255m로 낮아지는 동안 이 값과 서 있는 높이의 합을 2.45m로 잘못 적어 두고 지켰다(known-issues 69번).
    offsetY: 2.345,
    // 평상시 토리가 서는 화면의 가로 자리. 화면 왼쪽 끝에서 잰 화면 폭의 비율이고 0.5가 가운데다(2026-12-04 사용자 지시, 0.3은 자리값).
    // 방의 끝이나 끊기는 선에 닿으면 화면이 멈추고 토리가 오른쪽으로 걸어간다. 결투 중에는 화면이 결투장에 머문다.
    anchorX: 0.3,
    // 맵 그림이 끝나는 쪽으로는 화면을 밀지 않는다(2026-12-05 사용자 지시, rooms/viewAreas.ts). 끄면 방의 끝과 끊기는 선에서만 멈춘다.
    confine: true,
    // 화면 가장자리에 이 폭(m)보다 좁게 걸친 그림은 위로 따라 올라갈 곳으로 세지 않는다. 자리값이다
    confineMinWidth: 1,
    // 공중에서는 화면 높이를 마지막으로 선 높이에 붙잡고, 내려선 뒤에 새 높이로 옮겨 간다(2026-12-12 사용자 결정, view/camera.ts).
    // 공중에서도 몸통을 따라 올라갔더니 #9에서 뛸 때마다 바닥과 날아오는 덩굴이 화면 아래로 밀려났다(known-issues 110번).
    // 끄면 예전처럼 공중에서도 몸통을 따라간다.
    holdInAir: true,
    // 공중에서 몸통이 화면 위 끝에 이 거리보다 가까워지면 그만큼 따라 올라간다. 서 있을 때 몸통은 화면 위 끝에서
    // 5.9m 아래라 4.4m 넘게 솟아야 움직이고, 점프(1.33m)로는 움직이지 않는다. 자리값이다
    airTopMargin: 1.5,
    // 몸통이 화면 아래 끝에서 이 높이보다 내려가면 바로 따라 내려간다(낭떠러지에서 떨어지고 내려설 때). 서 있을 때 몸통은
    // 화면 아래 끝에서 1.255m 위라, 이보다 크게 두면 서 있는 화면이 내려간다. 공중에서 화면 높이를 붙잡을 때만 쓴다. 자리값이다
    airBottomMargin: 1.0,
    // 보스전 결투장에 있는 동안 싸움터를 화면 한가운데에 두고 움직이지 않는다(2026-12-17 개발 담당, view/arenaCamera.ts). 끄면 토리를 따라간다
    arenaFixed: true,
    // 그때 바닥 선에서 화면 아래 끝까지의 높이(화면 px). 평소 화면(100)보다 높아 왼쪽 아래의 무기 칸과 대사 상자가 바닥의 빨간 장판과 발을 덮지 않는다
    arenaFloor: 128,
  },
  // 맵 사이의 장면 전환(PLAN 10절 묶음 차). 시간은 자리값이고, 그동안 게임은 멈추지 않는다.
  // 2026-12-15 개발 담당의 "냅다 투기장에 떨어져서 전투하지 말고, 맵 이동이든 뭐든 연출 한 번 넣고". 모두 자리값이다.
  // 연출 담당이 장면을 만들어 오면 src/assets/arena-entrance/에 넣어 통로 그림 대신 튼다. 통로의 모습은 config/entranceLook.ts에 있다.
  entrance: {
    fadeOutSeconds: 0.45, // 진행자의 문을 지나면 이 시간 동안 어두워진다
    passageSeconds: 3.2, // 어두운 통로를 걷는 시간. 끝의 밝은 문이 다가오고 관중 소리가 커지다가, 빛이 화면을 하얗게 덮는다
    fadeInSeconds: 3.2, // 빛이 걷히고 결투장의 등이 하나씩 켜지며 카메라가 싸움터의 시야로 내려오는 시간
    walkPace: 0.42, // 옆문에서 걸어 나오는 빠르기(걷는 속도에 곱한다). 걷는 동안 보스에게 조명이 떨어진다
    walkSeconds: 2.2, // 드러난 뒤 옆문에서 걸어 나오는 시간. 싸움이 시작되는 자리를 넘으면 일찍 끝난다
    // 한 번 본 뒤(회귀해서 다시 들어설 때)의 짧은 들어서기. 셋을 더해 1.5초 안팎이다(2026-12-16)
    quickOutSeconds: 0.25,
    quickPassageSeconds: 0.75,
    quickInSeconds: 0.5,
    skipSeconds: 0.35, // 통로에서 스페이스를 누르면 이만큼 남은 때로 넘어가, 빛이 덮으며 끝난다
    crowdGate: 0.15, // 결투장 문이 열렸을 때 관중 소리
    crowdStart: 0.15, // 통로에 들어설 때 관중 소리
    crowdPeak: 1, // 통로 끝에서 관중 소리
    crowdFight: 0.45, // 보스전 동안 이어지는 관중 소리
  },
  sceneChange: {
    fadeOutSeconds: 0.2, // 끊기는 선을 넘으면 이 시간 동안 어두워진다
    fadeInSeconds: 0.3, // 카메라를 옮긴 뒤 이 시간 동안 밝아진다
    margin: 0.3, // 몸통 중심이 선을 이만큼 넘어야 넘어간다. 선 위에서 왔다 갔다 해도 되풀이되지 않게 한다(m)
  },
  physics: {
    gravity: 9.81, // m/s², 아래쪽
    solverIterations: 16, // Rapier 기본값 4로는 꼬리가 늘어난다(known-issues 1번)
    maxStepsPerFrame: 5, // 이보다 밀린 시간은 버린다
  },
  view: {
    interpolate: true,
    // 디자인 담당의 배경 그림(PLAN 10절 묶음 마). 배경 앞에서 토리나 예고가 묻히면 끄고 수업에 낸다.
    backdrop: true,
    // 배경 그림의 밝기(1이면 그대로). 토리와 상대가 앞으로 나와 보이게 배경을 어둡게 누른다. 자리값이다.
    backdropShade: 0.6,
    // 보스전 동안 싸움터 뒤의 기계와 하늘(먼 층)의 밝기. 앞의 검은 구조물은 backdropShade 그대로 두어, 빛나는 기계 앞에 실루엣으로 선다(2026-12-17)
    arenaShade: 0.85,
    // 화면을 이 크기(px)의 칸으로 묶어 도트처럼 보이게 한다. 0이면 끈다. 팀이 도트와 일반 그래픽을 견주어 보게 하려는 것이다(PLAN 2.6, 11.4의 13번).
    pixelSize: 0,
  },
  // 오프닝 뒤 첫 판의 연출(2026-12-15 연출 담당). 타이틀에서 오프닝을 본 뒤 열리는 판에만 한 번 나온다. 회귀하거나 방을 옮겨도 다시 나오지 않는다
  intro: {
    enabled: true, // 끄면 줌과 속말 띠 없이 바로 시작한다
    // 처음에는 화면을 토리 쪽으로 이만큼 당겨(배) 시작한다. 카메라가 따라가는 방식은 그대로다. 당긴 화면은 맵 그림 밖으로 나가지 않는다
    zoom: 1.6,
    // 시작 자리에서 오른쪽으로 이만큼(m) 가면(허수아비 조금 앞) zoomOutSeconds초에 걸쳐 원래 화면으로 넓힌다(2026-12-15 밤 연출 담당).
    // 한 번 넓힌 뒤에는 왼쪽으로 돌아가도 다시 당기지 않는다
    zoomOutAfter: 8.5,
    zoomOutSeconds: 1,
    // 판이 열린 뒤 첫 속말이 뜨기까지(초). 눈을 뜨고 흐린 화면이 걷힌 뒤(blurSeconds)에 뜨게 둔 자리값이다(2026-12-16 연출 담당)
    captionDelay: 3.2,
    captionSeconds: 4.5, // 첫 속말이 다 나온 뒤 머무는 시간(초)
    captionFadeSeconds: 0.8, // 창과 글이 나타나고 사라지는 시간(초)
    lineSeconds: 2.6, // 다음 속말들이 머무는 시간(초)
    lineEvery: 2.5, // 앞 속말이 사라진 자리에서 이만큼(m) 더 가면 다음 속말이 뜬다. "나루다!"는 나루가 화면에 보일 때 뜬다
    // 눈을 뜰 때 화면이 흐렸다가 blurSeconds초에 걸쳐 선명해지고, 그동안 화면이 살짝 흔들거린다(2026-12-16 연출 담당). 흐림(px), 흔들리는 폭(px),
    // 기우는 각(도), 1초에 흔들리는 횟수다. 흔들림도 흐림과 함께 잦아든다. 모두 자리값이다
    blurSeconds: 2.6,
    blurPx: 9,
    swayPx: 10,
    swayDegrees: 0.8,
    swayHz: 0.45,
  },
  // 쓰러져 E를 꾹 눌러 꼬리를 자른 뒤의 회귀 연출(2026-12-16 연출 담당). 오프닝의 전화선을 자르는 영상을 자르는 순간까지 틀고, 하얀 섬광이
  // 화면을 가득 채웠다가 걷히며 흐릿하게 흔들리는 화면에서 바닥에 남은 꼬리 끝을 당겨 비춘다. 그동안 게임은 멈춘다. 모두 자리값이다
  rewindScene: {
    enabled: true,
    videoRate: 1.5, // 영상을 트는 빠르기(배)
    cutAt: 3.2, // 영상에서 전화선이 끊긴 직후(초, 영상의 시간). 여기서 섬광이 터진다
    volume: 0.6,
    flashInSeconds: 0.8, // 섬광이 화면을 가득 채우는 시간
    flashOutSeconds: 3, // 섬광이 걷히는 시간. 그동안 화면이 흐릿하게 흔들리다 선명해진다
    holdSeconds: 0.8, // 다 걷힌 뒤 꼬리 끝을 비춘 채 머무는 시간
    blurPx: 10,
    swayPx: 12,
    swayDegrees: 1,
    swayHz: 0.6,
    zoom: 2.4, // 꼬리 끝을 당겨 비추는 배율
    tipBehind: 0.6, // 잘린 꼬리 끝이 토리 꼬리 끝에서 뒤로 떨어져 놓인 거리(m)
    tipFallShare: 0.35, // 섬광이 걷히는 시간 가운데 꼬리 끝이 떨어져 바닥에 눕기까지의 몫(0~1)
    // 연출 내내 나는 회중시계의 째깍 소리 크기와, 연출이 끝나 꼬리 불빛이 꺼지는 것을 보여 줄 때 잦아드는 시간(초)
    tickVolume: 0.4,
    tickFadeSeconds: 1.2,
    // 회귀한 뒤 눈을 뜨기 전 검은 화면 가운데에 연출 담당의 글을 띄운다(config/dialogue.ts의 REWIND_LINES, 첫 회귀에만)
    captions: true,
    // 잔상을 골라 돌아가는 회귀(recall)의 맨 처음 위기에서, 세상이 멈춘 뒤 이 장면이 시작될 때까지(초). 코앞에서 멈춘 공격을 알아볼 만큼 둔다
    giftAfterSeconds: 0.9,
    giftFadeInSeconds: 0.6, // 하얗게 찬 화면 위로 글의 검은 화면이 덮이는 시간
    giftFadeOutSeconds: 1, // 글이 끝나고 검은 화면이 걷혀 멈춘 싸움이 다시 보이는 시간
  },
  // #3(다리)에 처음 들어서면 토리의 속말(BRIDGE_MONOLOGUE)이 뜨고, 카메라가 moveSeconds초에 걸쳐 부서진 다리로 갔다가 holdSeconds초 머물고
  // 같은 시간에 걸쳐 토리로 돌아온다. 그동안 게임은 멈춘다. 자리값이다
  bridgeLook: {
    enabled: true,
    moveSeconds: 1,
    holdSeconds: 1.8,
    carryOver: false, // 켜면 비춘 뒤 끊긴 다리 너머로 바로 옮긴다. 연출 담당이 순간이동은 원하지 않아 껐다(2026-12-16)
  },
  // 보라 덤불 앞의 속말 사이에 카메라가 moveSeconds초에 걸쳐 바닥의 뚜껑 밑에 놓인 독니로 갔다가 holdSeconds초 머물고 같은 시간에 걸쳐 돌아온다.
  // 그동안 게임은 멈춘다. 뚜껑 위에 stillSeconds초 멈춰 서 있으면 화면을 낮춰 뚜껑 윗면에서 lidDepth(m) 밑까지 내려다본다. 자리값이다(2026-12-16)
  fangLook: {
    enabled: true,
    moveSeconds: 1,
    holdSeconds: 2.2,
    stillSeconds: 0.4,
    lidDepth: 2.2,
  },
  // #2의 첫 덩굴 연출(2026-12-16 연출 담당). 시간과 배율은 자리값이다
  trapScene: {
    enabled: true,
    zoom: 2, // 토리에게 다가간 배율
    zoomSeconds: 0.7,
    quakeSeconds: 1.2, // 둘째 속말 뒤 땅이 크게 울리는 시간
    quakeShake: 0.012, // 그때 화면이 흔들리는 폭(화면 크기에 대한 비율). 둘째 속말이 뜰 때는 이것의 40%로 흔들린다
    panSeconds: 1, // 바위로 옮겨 가는 시간
    lookZoom: 1.35, // 바위를 비추고 따라가는 배율
    holdSeconds: 0.4, // 바위를 비춘 채 기다리는 시간. 그 뒤 바위가 흔들리다 구른다
    rollMaxSeconds: 6, // 바위를 따라가는 가장 긴 시간
    backSeconds: 0.8, // 다시 넓어지는 시간
    hitRed: 0.95, // 바위에 맞으면 화면 가장자리가 붉어지는 짙기(맞을 때의 붉은 빛과 같은 것)
    hitRedSeconds: 0.7,
  },
  // #4 나루의 폭탄 연출(2026-12-16 연출 담당). 자리값이다
  naruBomb: {
    enabled: true,
    panSeconds: 0.9, // 기폭 장치를 누른 뒤 문으로 옮겨 가는 시간
    zoom: 1.5, // 문을 당겨 비추는 배율
    holdSeconds: 1.6, // 터지고 문 쪽을 비추는 시간
    backSeconds: 0.9, // 토리에게 돌아오는 시간
    shake: 0.02, // 터질 때 화면이 흔들리는 폭(화면 크기에 대한 비율)
  },
  // 폐품공장의 분위기(2026-12-16 연출 담당). 자리값이다
  factoryMood: {
    steamMinSeconds: 3, // 연기가 뿜어져 나오는 쉬이익 사이의 가장 짧은 간격
    steamMaxSeconds: 10,
    fog: true, // 끄면 안개를 띄우지 않는다
    fogAlpha: 0.45,
    fogInSeconds: 2.5, // 안개가 나타나며 다가오는 시간
    fogShift: 0.08, // 안개 반쪽이 가운데로 다가오는 거리(화면 폭에 대한 비율)
    fogWidth: 0.62, // 안개 반쪽 한 장의 폭(화면 폭에 대한 비율)
    fogSink: 0.5, // m. 안개 아래 끝을 땅보다 이만큼 아래에 둔다
    // 첫 전투 동안 맨 앞 층(고철과 풀숲)을 감춘다(2026-12-16). 화면 양쪽 아래의 통과 상자가 벽 가까이의 토리와 상대를 다 가려서, 어디에 있는지도
    // 무엇을 하는지도 보이지 않았다(known-issues 178번). 싸움이 끝나면 돌아온다. 1이면 길에서와 똑같이 보인다
    fightFront: 0,
  },
  // 마을, 폐품공장, 경기장에 들어설 때 뜨는 이름(2026-12-17 개발 담당). 자리값이다
  areaTitle: {
    enabled: true,
    seconds: 2.2,
    height: 0.3,
    shade: 0.65,
  },
  // 마을 바깥길(#1, #2)에 날리는 나뭇잎(2026-12-17 개발 담당). 타이틀의 잎과 같은 그림이다. 자리값이다
  villageLeaves: {
    enabled: true, // 끄면 잎이 날리지 않는다
    // 2026-12-17에 개발 담당이 잎이 너무 많고 느리고 또렷하다고 해서 18장을 앞뒤 합쳐 8장으로, 0.4m를 0.15m로, 바람을 두 배로 바꿨다
    count: 4, // 토리 뒤로 날리는 잎. 절반은 큰 나무와 땅 그림 뒤로 지나간다
    size: 0.15, // m. 토리 뒤의 잎의 긴 변. 잎마다 0.75~1.3배로 흩는다
    wind: 2.2, // m/s. 보통 잎이 오른쪽으로 실려 가는 빠르기
    alpha: 1,
    lifeSeconds: 2.4, // 잎 하나가 떠올랐다 사라지는 시간. 잎마다 0.8~1.25배로 흩는다. 보통 화면 폭의 절반쯤 날아간다
    frontCount: 4, // 토리 앞으로 크게 번져 지나가는 잎
    frontSize: 0.55, // m. 토리 앞의 잎의 긴 변. 잎마다 0.75~1.25배로 흩는다
  },
  // 패럴랙스 배경(2026-12-15 연출 담당). 먼 층이 카메라를 따라가는 비율이다. 1이면 땅과 똑같이 움직이고 0이면 화면에 붙어 움직이지 않는다.
  // 2D 횡스크롤에서 흔히 쓰는 값(하늘 0~0.2, 먼 건물 0.3~0.5, 가까운 건물 0.6~0.8)에서 고른 자리값이다. 세로는 가로보다 약하게 둔다.
  parallax: {
    enabled: true, // 끄면 먼 층을 숨긴다
    far1X: 0.15, // 가장 먼 층(하늘과 먼 동굴)
    far1Y: 0.1,
    far2X: 0.35, // 흐린 마을과 동굴
    far2Y: 0.25,
    far3X: 0.65, // 마을 집들
    far3Y: 0.55,
    // 화면 가운데가 이 자리(맵 그림 네모의 왼쪽 위에서 잰 폭과 높이의 비율)에 올 때 모든 층이 피그마의 구도대로 겹친다.
    // 가로는 가운데(연출 담당 결정), 세로는 마을의 평평한 길에 섰을 때의 화면 가운데다.
    anchorX: 0.5,
    anchorY: 0.65,
    // 2026-12-16 연출 담당: #1~#2 마을의 맨 앞 층. 화면 폭에 맞춰 화면 아래에 붙인다. 크기와 내림은 자리값이다
    front: true,
    frontScale: 1,
    frontDrop: 0,
  },
  // 효과음(PLAN 10절 "12월 9일~14일", 3.1). 사건마다 낼 소리는 src/audio/cues.ts가, 소리 하나하나의 재료와 크기는 src/audio/sounds.ts가 정한다.
  // 여기의 크기는 묶음마다 곱하는 배율이고 모두 자리값이다. 팀이 배포된 주소에서 들어 보고 맞춘다.
  sound: {
    enabled: true, // 끄면 소리를 내지 않는다
    volume: 0.8, // 전체 크기(0~1)
    moveVolume: 0.7, // 꼬리 공격, 독니, 대시, 점프, 착지, 버둥거림
    hitVolume: 0.9, // 맞힘, 맞음, 쓰러짐, 깔림, 꼬리가 끊김
    worldVolume: 0.8, // 덫, 바위 조각, 덩굴, 경비 몬스터의 예고, 상대의 공격, 무기와 열쇠, 문, 보스전 2페이즈
    // 배경음악(src/audio/music.ts). 효과음이 묻히지 않게 작게 깐다
    musicVolume: 0.5,
    musicDowned: 0.3, // 쓰러지거나 꼬리를 자르는 동안 음악 크기에 곱한다
    musicFadeSeconds: 2, // 길의 곡과 전투 곡이 바뀌는 데 걸리는 시간(초)
    // 소리 폴더(src/assets/sounds)의 녹음 파일을 사용한다. 끄면 모든 소리를 코드로 합성한 소리로 낸다. 둘을 들어 보고 고르려는 것이다
    files: true,
    // 같은 소리를 낼 때마다 높낮이를 이만큼(%) 안에서 흔든다. 같은 소리가 되풀이되어 기계처럼 들리지 않게 하는 게임의 관례다
    pitchJitter: 6,
    // m/s. 이 빠르기 이상으로 땅에 닿을 때만 착지 소리가 난다. 점프의 꼭대기에서 내려오면 6.6m/s, 0.2m 턱을 내려서면 2.6m/s다
    landFrom: 2.5,
  },
  // 토리의 겉모습(PLAN 10절 2단계 묶음 바). 디자인 담당의 도마뱀 그림(2026-11-30)에서 잰 비율과 뽑은 색이다.
  // 윤곽은 src/tori/drawing.ts에 그림에서 옮겨 두었고(750px이 1m), 여기에는 굵기와 색만 둔다.
  look: {
    // 머리 그림의 배율. 2026-11-30 그림의 머리를 이만큼 줄여, 머리 위가 걷기 프레임의 눈 위(바닥에서 0.53m)에, 코끝이 0.40m 높이에 오게 했다(2026-12-02).
    // 몸통 그림은 따로 배율을 두지 않고 몸 치수(legs.frontX + legs.hindX, torso.thickness)에서 정한다(src/tori/drawing.ts의 drawScale)
    headScale: 0.66,
    legWidth: 0.095, // 앞다리의 어깨 굵기. 그림의 위팔(71px). 팔꿈치, 아래팔, 발목의 굵기는 이 값에 대한 비율로 그림에서 쟀다
    tailBase: 0.185, // 꼬리 밑동 굵기. 그림의 꼬리 밑동(139px)
    tailTaper: 0.8, // 꼬리가 가늘어지는 모양. 굵기는 밑동 굵기 × (1 - 끝까지 간 비율)^이 값이다. 1이면 곧게 줄고, 작을수록 끝까지 통통하다
    spotSize: 0.037, // 회귀 비늘(그림의 푸른 점)의 반지름. 그림에서 28px
    outline: 0.004, // 어두운 외곽선 두께. 그림에는 외곽선이 없어 배경과 갈릴 만큼만 얇게 둔다. 굵으면 평평해 보인다
    rim: 0.005, // 외곽선 바깥의 밝은 테 두께. 어두운 배경 앞에서 윤곽을 살린다
    detail: 2, // 토리를 그리는 캔버스의 해상도(화면 px의 몇 배인지). 크면 또렷하고 무겁다
    colorBody: 0x38855b, // 옆구리 가운데. 아래 색들과 섞어 명암 단계를 만든다(src/tori/drawing.ts의 shadeFor)
    colorUpper: 0xc8e5aa, // 빛을 받는 등 쪽의 밝은 면
    colorBack: 0xf5ffe7, // 등과 정수리의 가장자리를 따라가는 밝은 테
    colorBelly: 0x0d5037, // 배 쪽의 그늘
    colorHead: 0x74b466, // 머리 위쪽. 밝은 면과 옆구리 사이의 색으로도 쓴다
    colorThroat: 0x3c9575, // 입 아래의 턱
    colorFarLeg: 0x04301f, // 먼 쪽 다리. 그림에서는 배 밑 그늘에 들어 아주 어둡다
    colorTail: 0x62a157, // 꼬리 옆면. 그림의 꼬리는 옆구리보다 노랗고 밝다
    colorOutline: 0x0b2419,
    colorRim: 0xe2f5c8,
    colorSpot: 0x26c2e0, // 켜진 비늘
    colorSpotCore: 0xd8fdfd, // 켜진 비늘의 빛나는 가운데
    colorSpotRim: 0x007293, // 켜진 비늘의 테두리
    colorSpotOff: 0x24443d, // 꺼진 비늘
  },
  // 디자인 담당이 그린 움직임 프레임(src/assets/tori/, docs/art-spec.md의 "캐릭터 움직임 프레임"). 2026-12-02에 걷기 4장을, 2026-12-09에 1타 3장을 받았다.
  // 1초에 6장은 디자인 담당의 지정이고, 나머지는 디자인 담당의 답이 오기 전의 임시값이다. 놓는 계산은 src/view/toriFrames.ts에 있다.
  frames: {
    enabled: true, // 끄면 예전처럼 언제나 코드로 그린다
    walk: true, // 걷기. 받은 프레임을 순서대로 돌린다
    idle: true, // 서 있기. 그림이 아직 없어, 마지막에 보인 걷기 프레임에서 멈춘다
    air: true, // 점프와 떨어짐. 그림이 아직 없어, 마지막에 보인 걷기 프레임에서 멈춘다
    attack: false, // 공격처럼 꼬리가 일하는 동안. 1타는 아래 attack1이 정하고, 그림이 없는 무기의 동작, 자른 꼬리의 1타는 코드로 그린다. 켜면 걷기 프레임에 멈춘 채로 친다
    // 쓰러진 모습과 깔린 모습. 그림이 아직 없어 마지막에 보인 걷기 프레임에 멈춘다. 코드로 그린 몸이 버둥거리는 모습은 2026-12-14에
    // 개발 담당이 없앴다(10절 3단계). 위기는 느려지는 세상과 비네트가 알린다. 끄면 예전처럼 코드로 그린다
    downed: true,
    pinned: true,
    // 꼬리를 자른 뒤에도 프레임으로 그린다. 그림의 꼬리는 자르지 않은 길이라서, 자른 횟수의 세로선(아래 cutX1~3)에서 꼬리를 끊고
    // 꼬리 끝 쪽을 지운 그림을 쓴다(src/view/frameCut.ts). 가시가 구간과 함께 하나씩 떨어진다. 끄면 예전처럼 자른 뒤에는 코드로 그린다.
    // 2026-12-04에 켰다. 전에는 첫 절단 뒤로 게임이 끝날 때까지 디자인 담당의 그림이 보이지 않았다
    cutTail: true,
    // 꼬리를 끊는 세로선(그림 px, 오른쪽을 보는 그림의 x). 1, 2, 3번째 절단마다 하나이고, 선의 왼쪽(꼬리 끝 쪽)이 지워진다.
    // 걷기 프레임 네 장의 가시(바깥부터 x 61~128, 165~213, 265~315)를 모두 피해, 그 절단에 떨어질 가시의 몸 쪽 끝과
    // 남을 가시 사이에 두었다(2026-12-04 측정). 셋째 선은 3번 장에서 x 326부터 뒷다리와 꼬리가 붙어 있어 그 앞에 두었다
    cutX1: 150,
    cutX2: 238,
    cutX3: 320,
    fold: false, // 끄면 방향 키를 누른 순간 한 번에 뒤집힌다. 켜면 코드로 그린 토리처럼 move.turnSeconds 동안 가로로 접히며 넘어가는데, 그동안 그림이 찌그러져 보인다
    fps: 6, // 걷기를 1초에 몇 장 넘기는지. 디자인 담당 지정(2026-12-02). 걷는 빠르기와 상관없이 시간으로 넘긴다
    // 길의 작은 몬스터(돌진과 뛰어들기)를 팀원이 새로 그린 두 발로 걷는 몬스터(src/assets/walker, 2026-12-16)로 그린다. 끄면 예전처럼 코드로 그린다(art/critter.ts).
    // 키는 보이는 그림만 정하고, 맞는 범위는 방 데이터(rooms/giSection.ts)의 폭과 높이 그대로다. 모두 자리값이다
    walkerArt: true,
    chargerHeight: 0.85, // m. 돌진 몬스터 그림의 키
    leaperHeight: 0.7, // m. 뛰어들기 몬스터 그림의 키
    walkerCycle: 0.45, // m. 걷기 여덟 장이 한 바퀴 도는 동안 걷는 거리. 발이 미끄러져 보이면 줄인다
    // 첫 전투 상대를 연출 담당이 고른 보라 도마뱀 그림(src/assets/midboss, 2026-12-16)으로 그린다. 끄고 열면 같은 날 드라이브로 받은 분홍 L(src/assets/foe1)이다.
    // 고른 쪽의 그림만 불러온다(scenes/BootScene.ts). 분홍으로 바꾸면 foe1.tailSwipe를 켜고 tailLength를 0.9, tailTop을 0.8로 함께 바꾼다
    midBoss: true,
    // 나루(보스)를 디자인 담당의 그림(src/assets/naru/idle.png, 2026-12-09) 한 장을 휘어 움직여 그린다(view/naruView.ts). 끄면 예전처럼 네모로 그린다
    naruIdle: true,
    // 그림에서 몸 가운데(뒷다리와 앞다리 사이)의 x(px, 오른쪽을 보는 그림). 이 자리가 보스의 판정 상자 가운데에 온다. 그림 높이는 판정 상자의 키와 같게 맞춘다. 눈으로 맞춘 임시값이다
    naruCenterX: 390,
    // 말을 거는 나루(#2와 #4)를 연출 담당의 그림 여덟 장(src/assets/naru/talk-*.png, 2026-12-15)으로 그린다. 끄면 예전처럼 코드로 그린 자리표시다.
    // 꼬리를 아래에 두고 가만히 있다가, naruTalkMinSeconds~naruTalkMaxSeconds초 사이의 무작위 시간마다 한 번씩 꼬리를 들어 올렸다 내린다(연출 담당 결정)
    naruTalk: true,
    naruTalkHeight: 1.2, // 그림 전체의 높이(m). 처음에 자리표시 인물(1.46m)과 비슷하게 1.5로 뒀다가 2026-12-15 밤에 연출 담당의 말대로 20% 줄였다
    naruTalkCenterX: 430, // 그림에서 몸 가운데(뒷다리와 앞다리 사이)의 x(px, 오른쪽을 보는 그림). 인물이 선 자리에 온다. 눈으로 맞춘 임시값이다
    naruTalkFps: 10, // 꼬리를 드는 동안 1초에 몇 장 넘기는지
    naruTalkMinSeconds: 3,
    naruTalkMaxSeconds: 10,
    // 나루가 움직일 때 연출 담당의 걷기와 뛰기 그림(src/assets/naru/walk-*, run-*, 2026-12-15 밤)을 쓴다. 보스전의 나루와 길의 나루 모두다.
    // 크기는 그 자리에서 쓰는 그림(서 있는 나루, 말 거는 나루)의 눈 크기에 맞춘다(view/naruArt.ts의 NARU_EYE)
    naruMove: true,
    naruMoveCenterX: 215, // 걷기와 뛰기 그림에서 몸 가운데(앞다리와 뒷다리 사이)의 x(px). 눈으로 맞춘 임시값이다
    naruWalkFps: 9, // 걷기 1초에 몇 장. 받은 GIF는 한 장 0.11초다
    naruRunFps: 14, // 뛰기 1초에 몇 장. 받은 GIF는 한 장 0.07초다
    // 보스전의 나루가 이보다 빨리(m/s) 움직이면 걷기, naruRunFrom보다 빠르면 뛰기 그림이다
    naruWalkSpeed: 0.3,
    naruMoveFrom: 3,
    // #2의 나루(2026-12-15 밤 연출 담당). 처음에 화면에 잡히면 왼쪽 naruWalkIn(m)에 서 있다가 걸어 와서 지금 자리에 앉는다.
    // 토리가 #2의 덩굴 덫에 걸리면 덩굴 위를 뛰어넘어 naruRunSpeed(m/s)로 오른쪽 길을 달려 다음 맵 쪽으로 사라진다
    naruWalkIn: 3,
    naruRunSpeed: 7,
    naruWalkInSpeed: 1.2, // 걸어 들어올 때의 빠르기(m/s)
    naruRunJump: 1.1, // 덩굴을 뛰어넘는 높이(m)
    // 기획 담당이 그린 무기 그림(2026-12-12)을 꼬리 끝과 길에 쓴다. 근접 강타 무기는 스프레이 통이고 치는 동안 노즐에서 불이 나오며,
    // 덩굴을 끊는 무기는 표창이다. 끄면 예전처럼 코드로 그린 도형이다(view/weaponArt.ts)
    weaponArt: true,
    // 보스가 깐 덫을 기획 담당이 그린 초록 덤불 두 장(2026-12-12)으로 그린다. 갈색 덤불은 가시덤불에만 쓴다(PLAN 5절). 끄면 예전처럼 바닥을 기는 줄기를 코드로 그린다
    bushArt: true,
    // #4의 가시덤불을 갈색 덤불 그림으로 겹쳐 쌓아 그린다(view/bushWall.ts). 2026-12-12에 #3의 덩굴 벽을 그리려고 만들었고, #3은 2026-12-14에 나무상자 더미로 바꿨다(PLAN 8.2). 끄면 예전처럼 코드로 그린 줄기다
    wallBushArt: true,
    // 2026-12-16 연출 담당: 주황과 흰 빗금의 임시 발판을 쇠 발판 그림으로 그린다. 길이는 발판 그대로이고 그림의 높이(m)는 자리값이다
    platformArt: true,
    platformArtHeight: 0.3,
    // 길의 덩굴 덫(#2, #7)을 초록 덤불 그림만 덫의 키만큼 겹쳐 쌓아 그린다(2026-12-14 사용자 지적. 기획 담당이 12-12에 물었던 것, PLAN 11.11).
    // 끄면 예전처럼 코드로 그린 식물 한 줄기다
    trapBushArt: true,
    walkSpeed: 0.15, // 땅에서 이 빠르기(m/s)보다 빠르게 움직이면 걷는 것으로 본다. 걸음 박자(src/tori/pose.ts)가 도는 빠르기와 같다
    width: 1.57, // 프레임 캔버스의 가로(868px)를 이만큼(m)으로 놓는다. 그림 속 토리(가로 약 810px)가 디자인 담당이 지정한 220px(150px이 1m)이 되는 값이다
    centerX: 434, // 캔버스에서 몸통 가운데로 삼는 x(그림 px). 캔버스 가로의 가운데다. 이 줄을 축으로 좌우를 뒤집는다
    // 걷기 프레임 네 장은 코를 든 쪽으로 기울게 그려져, 디딘 앞발의 맨 아래가 디딘 뒷발보다 그림 px로 19~36px 높다(2026-12-04 측정).
    // 그림 파일은 고치지 않고, 네 장을 같은 각만큼 숙여 놓는다. 장마다 다르게 돌리면 걸을 때 그림이 흔들린다.
    // 6.3도에서 1, 3, 4번 장은 디딘 앞발과 뒷발의 맨 아래 차이가 4.6px(0.84cm) 안이다. 2번 장은 앞발 둘이 들린 장이라 뒷발만 땅에 닿는다.
    levelDeg: 6.3,
    // 장마다 발이 닿는 줄(그림 px). 몸통 가운데 줄(centerX)에서, 숙인 뒤 가장 낮은 발끝을 지나는 수평선이 원래 그림에서 있는 y다.
    // 숙이기 전 네 장의 발바닥 맨 아래 줄은 384, 388, 389, 394였다. 다섯째 장부터는 footY4를 쓴다.
    footY1: 389,
    footY2: 383,
    footY3: 382,
    footY4: 395,
    slope: true, // 땅에 있을 때 프레임을 땅의 기울기만큼 돌린다. 끄면 예전처럼 늘 수평으로, 판정 몸 아래에 놓는다
    backFootX: 360, // 땅의 기울기를 재는 뒷발 자리(그림 px). 네 장의 디딘 뒷발 끝은 x 372~455이고, 그보다 조금 뒤를 잰다
    frontFootX: 670, // 앞발 자리(그림 px). 디딘 앞발 끝은 x 568~658이다. 둘 사이가 넓을수록 꼭짓점에서 그림이 천천히 돈다(380과 650에서는 마을 오르막 아래 끝에서 한 스텝에 2.2도였다)
    slopeHz: 4.5, // 그림의 각도가 땅의 기울기를 따라가는 빠르기(Hz). 꺾은선의 꼭짓점을 지날 때 튀지 않게 한다. 마을 오르막에서 한 스텝에 1.94도까지 돈다(6에서는 2.4도). 4로 낮추면 29도 비탈에서 발이 2cm 넘게 뜬다
    maxSlopeDeg: 50, // 이보다 가파르게 재진 땅은 턱이나 낭떠러지로 보고 기울기를 재는 데 쓰지 않는다. 맵의 가장 가파른 비탈은 44도다
    landSeconds: 0.15, // 뛰거나 내려앉을 때, 판정 몸을 따르는 공중 자리와 땅에 붙인 자리 사이를 옮겨 가는 시간(초)
    tiltSeconds: 0.3, // 뛰어오르면 땅의 기울기에서 수평으로, 내려앉으면 수평에서 땅의 기울기로 돌아가는 시간(초)
    // 꼬리 공격 1타(몸 돌려 후려치기, config/moves.ts의 spinLash)의 프레임 여섯 장(attack1-01~06.png). 2026-12-09 오후에 그린 팀원이
    // 오전의 세 장을 다시 그려 보냈다. 1번 장은 꼬리를 몸 아래로 감은 웅크림, 2번과 3번 장은 꼬리를 칠 쪽 위로 휘두르며 말아 올리는 모습,
    // 4~6번 장은 칠 쪽을 등지고 꼬리를 칠 쪽 위로 뻗은 모습이다(세 장의 몸과 꼬리는 같고 휘두른 자국만 다르다).
    // 꼬리를 자른 뒤에는 장마다 재 둔 자리에서 그림의 꼬리를 끊어 그린다(view/toriFrames.ts의 ATTACK1_CUTS, 2026-12-12). 자른 뒤의 1타 그림을 따로 받으면 그것으로 바꾼다. 그림 속 꼬리 끝(무기를 다는 자리)은 view/toriFrames.ts의 ATTACK1_TIPS에 있다
    attack1: true,
    // 근접 강타 무기(heavyChop), 빠른 무기(quickFlick)도 1타 그림으로 그린다(2026-12-12). 이 동작들의 그림은
    // 아직 받지 않아서, 끄면 예전처럼 코드로 그린다. 넘기는 방식은 view/toriFrames.ts의 STRIKE_TRACKS에 있다
    attack1AllMoves: true,
    // 1타를 1초에 몇 장 넘기는지. 그림을 그린 팀원이 10으로 정했고, 판정은 5번 장(0.4~0.5초)부터라고 했다(2026-12-09, auto.lashHoldSeconds).
    // 동작과 함께 1타 빠르기 배율(auto.lashSpeed)만큼 빨리 넘어간다. 배율 1.2에서는 1초에 12장이고 5번 장은 0.33~0.42초다.
    // 여섯 장을 다 넘긴 뒤에는 몸이 칠 쪽을 등지고 있는 동안 마지막 장에 머문다(view/toriFrames.ts의 strikeIndex)
    attack1Fps: 10,
    // 1타 캔버스(1030×425px)에서 몸통 가운데로 삼는 x(그림 px). 1번 장의 가까운 뒷다리(x 445쯤)와 6번 장의 가까운 뒷다리(x 480쯤) 사이다.
    // 걷기 프레임은 몸통 가운데가 가까운 뒷다리 위라서, 1타가 시작하고 끝날 때 그림이 옆으로 튀는 폭을 양쪽 모두 20px 안으로 줄이는 값이다(2026-12-09 측정)
    attack1CenterX: 460,
    // 1타 캔버스에서 땅에 닿는 줄(그림 px). 오전의 세 장에서 디딘 발 맨 아래(약 389~395)로 잡았고, 걷기 프레임을 숙인 뒤의 발 줄(382~395)과 같은 높이다.
    // 오후의 여섯 장은 4~6번 장의 앞발 맨 아래가 391, 뒷발이 380~382라 그대로 둔다. 여섯 장에 한 줄을 쓴다. 1번 장은 뒷발이 이 줄보다 약 30px 위에 있고 감은 꼬리가 약 25px 아래로 내려온 채 그려져 있다
    attack1FootY: 390,
    // 숨은 무기의 독니 공격(config/moves.ts의 fang) 프레임 여덟 장(fang-01~07.png는 2026-12-10, fang-08.png는 12-14). 1번 장은 걷기 1번 장과 같은 그림이고,
    // 몸을 세우며 입을 크게 벌린 뒤 8번 장에서 입을 다문다. 꼬리를 자른 뒤에도 그림에서 꼬리를 끊어 프레임으로 그린다. 장마다 잰 발 줄과 자르는 선은 view/toriFrames.ts의 FANG_FRAMES에 있다
    fang: true,
    // 독니 공격을 1초에 몇 장 넘기는지. 그린 사람에게 아직 묻지 못해 1타와 같은 10으로 두었다. 보여 주는 차례(9장)가 0.9초라 동작의 길이와 같다
    fangFps: 10,
  },
};

export interface ParamMeta {
  label: string;
  /** 숫자 항목의 범위. 링크로 들어온 값도 이 범위로 자른다. */
  min?: number;
  max?: number;
  step?: number;
  /** 바꾸면 방을 처음부터 다시 만드는 항목 */
  rebuild?: boolean;
  /** 색(0xRRGGBB). 튜닝 패널에 색 고르개로 나온다. */
  color?: boolean;
}

/** 색 항목의 메타. 링크로 들어온 값도 0x000000~0xffffff 정수로 자른다. */
const color = (label: string): ParamMeta => ({ label, min: 0, max: 0xffffff, step: 1, color: true });

/** 키는 DEFAULTS의 경로다. 빠진 항목이 있으면 테스트가 실패한다. */
export const PARAM_META: Record<string, ParamMeta> = {
  'move.maxSpeed': { label: '걷는 속도 (m/s)', min: 0.5, max: 10, step: 0.1 },
  'move.instant': { label: '바로 걷고 바로 멈추기' },
  'move.accel': { label: '가속 (m/s²)', min: 0.5, max: 60, step: 0.5 },
  'move.decel': { label: '감속 (m/s²)', min: 0.5, max: 60, step: 0.5 },
  'move.airControl': { label: '공중 가감속 배율', min: 0, max: 1.5, step: 0.05 },
  'move.turnSeconds': { label: '돌아서는 시간 (초)', min: 0.05, max: 1, step: 0.01 },
  'jump.height': { label: '점프 높이 (m)', min: 0.2, max: 3, step: 0.01 },
  'jump.riseSeconds': { label: '꼭대기까지 걸리는 시간 (초)', min: 0.2, max: 1, step: 0.01 },
  'jump.fallGravity': { label: '내려올 때 중력 배율', min: 0.5, max: 3, step: 0.05 },
  'jump.maxFallSpeed': { label: '떨어지는 속도 상한 (m/s)', min: 2, max: 30, step: 0.5 },
  'jump.groundLockSeconds': { label: '뛴 직후 땅에 안 붙기 (초)', min: 0, max: 0.3, step: 0.01 },
  'jump.coyoteSeconds': { label: '떨어진 뒤에도 뛰는 시간 (초)', min: 0, max: 0.5, step: 0.01 },
  'jump.bufferSeconds': { label: '착지 전에 누른 점프 기억 (초)', min: 0, max: 0.5, step: 0.01 },
  'dash.unlockRewinds': { label: '대시가 열리는 회귀 횟수', min: 0, max: 3, step: 1 },
  'dash.distance': { label: '대시 거리 (m)', min: 0.5, max: 6, step: 0.1 },
  'dash.seconds': { label: '대시 시간 (초)', min: 0.05, max: 0.6, step: 0.01 },
  'dash.riseShare': { label: '빨라지는 시간 비율', min: 0, max: 0.5, step: 0.05 },
  'dash.fallShare': { label: '느려지는 시간 비율', min: 0, max: 0.5, step: 0.05 },
  'dash.cooldownSeconds': { label: '다시 대시까지 (초)', min: 0, max: 2, step: 0.05 },
  'dash.airDashes': { label: '공중 대시 횟수', min: 0, max: 3, step: 1 },
  'dash.airArc': { label: '공중 대시에도 점프 곡선 그대로' },
  'dash.stretch': { label: '대시 중 그림 늘이는 비율', min: 0, max: 0.5, step: 0.01 },
  'dash.tiltDeg': { label: '대시 중 그림 숙이기 (도)', min: 0, max: 30, step: 1 },
  'dash.passFoes': { label: '대시로 상대와 공격 지나가기' },
  'pose.slopeFollow': { label: '경사 따라 몸 기울이기 (0~1)', min: 0, max: 1, step: 0.05 },
  'pose.slopeSmoothSeconds': { label: '계단에서 경사 값 고르기 (초)', min: 0, max: 0.5, step: 0.01 },
  'pose.maxSlopeDeg': { label: '오를 수 있는 경사 한계 (도)', min: 10, max: 70, step: 1 },
  'pose.tiltHz': { label: '몸통 기울기 따라가는 빠르기 (Hz)', min: 0.3, max: 10, step: 0.1 },
  'pose.tiltDamping': { label: '몸통 기울기 출렁임 줄이기', min: 0.1, max: 2, step: 0.05 },
  'pose.leanDegPerAccel': { label: '출발과 멈춤에 쏠림 (도/m/s²)', min: 0, max: 3, step: 0.05 },
  'pose.airPitchDeg': { label: '공중에서 몸통 들기 (도/m/s)', min: 0, max: 5, step: 0.1 },
  'pose.leanMaxDeg': { label: '쏠림과 몸통 들기 상한 (도)', min: 0, max: 40, step: 1 },
  'pose.stepHz': { label: '턱에서 몸통 따라가는 빠르기 (Hz)', min: 0.5, max: 20, step: 0.5 },
  'pose.landDip': { label: '착지할 때 몸통 눌림', min: 0, max: 1.5, step: 0.05 },
  'pose.dipHz': { label: '눌린 몸통 돌아오는 빠르기 (Hz)', min: 0.5, max: 12, step: 0.1 },
  'pose.dipDamping': { label: '착지 뒤 통통 튐 줄이기', min: 0.1, max: 2, step: 0.05 },
  'pose.headHz': { label: '머리 숙이고 드는 빠르기 (Hz)', min: 0.5, max: 15, step: 0.1 },
  'pose.headDamping': { label: '머리 출렁임 줄이기', min: 0.1, max: 2, step: 0.05 },
  'pose.headResponse': { label: '머리 출발 반응 (0이면 천천히)', min: -1, max: 3, step: 0.1 },
  'pose.nodDeg': { label: '걸을 때 머리 끄덕임 (도)', min: 0, max: 15, step: 0.5 },
  'pose.headAirDeg': { label: '공중에서 머리 들기 (도/m/s)', min: 0, max: 8, step: 0.1 },
  'pose.headMaxDeg': { label: '머리 들기 상한 (도)', min: 0, max: 45, step: 1 },
  'pose.headLandDeg': { label: '착지할 때 머리 숙임 (도/초)', min: 0, max: 150, step: 1 },
  'pose.walkBob': { label: '걸을 때 몸통 오르내림 (m)', min: 0, max: 0.1, step: 0.005 },
  'pose.walkRockDeg': { label: '걸을 때 몸통 앞뒤 흔들림 (도)', min: 0, max: 10, step: 0.5 },
  'pose.walkArchDeg': { label: '걸을 때 등이 솟는 폭 (도)', min: 0, max: 15, step: 0.5 },
  'pose.walkFull': { label: '걸음 흔들림이 다 나는 속도 비율', min: 0.1, max: 1, step: 0.05 },
  'pose.headKeep': { label: '머리 각도 그대로 두기 (0~1)', min: 0, max: 1, step: 0.05 },
  'pose.headKeepY': { label: '머리 높이 그대로 두기 (0~1)', min: 0, max: 1, step: 0.05 },
  'pose.attackHz': { label: '공격 자세 따라가는 빠르기 (Hz)', min: 1, max: 20, step: 0.5 },
  'pose.attackReleaseHz': { label: '공격 끊은 뒤 자세 푸는 빠르기 (Hz)', min: 1, max: 20, step: 0.5 },
  'pose.attackDamping': { label: '공격 자세 출렁임 줄이기', min: 0.2, max: 1.5, step: 0.05 },
  'torso.length': { label: '몸통 길이 (m)', min: 0.5, max: 2, step: 0.05, rebuild: true },
  'torso.thickness': { label: '몸통 두께 (m)', min: 0.2, max: 0.5, step: 0.01, rebuild: true },
  'torso.clearance': { label: '배와 바닥 사이 (m)', min: 0.05, max: 0.5, step: 0.01, rebuild: true },
  'torso.footprint': { label: '바닥 딛는 판정 길이 (m)', min: 0.2, max: 1.4, step: 0.05, rebuild: true },
  'torso.stepHeight': { label: '걸어서 오르는 턱 높이 (m)', min: 0, max: 0.5, step: 0.01 },
  'torso.probeSpread': { label: '경사 재는 앞뒤 간격 (m)', min: 0.05, max: 0.8, step: 0.01 },
  'torso.probeReach': { label: '아래로 바닥 찾는 거리 (m)', min: 0.05, max: 1, step: 0.01 },
  'torso.dropSeconds': { label: '발판 아래로 내려가는 시간 (초)', min: 0.05, max: 1, step: 0.01 },
  'torso.mass': { label: '몸으로 미는 무게 (kg)', min: 0.5, max: 20, step: 0.1 },
  'head.radius': { label: '머리 반지름 (m)', min: 0.05, max: 0.4, step: 0.01, rebuild: true },
  'head.neckX': { label: '몸통에서 목까지 앞쪽 (m)', min: 0, max: 1, step: 0.01, rebuild: true },
  'head.neckY': { label: '몸통에서 목까지 위쪽 (m)', min: -0.5, max: 0.5, step: 0.01, rebuild: true },
  'head.forward': { label: '목에서 머리까지 앞쪽 (m)', min: -0.5, max: 0.5, step: 0.01, rebuild: true },
  'head.up': { label: '목에서 머리까지 위쪽 (m)', min: -0.5, max: 0.5, step: 0.01, rebuild: true },
  'head.reach': { label: '몸통에서 코끝까지 (m)', min: 0.2, max: 1.5, step: 0.01 },
  'legs.frontX': { label: '몸통에서 앞다리까지 (m)', min: 0, max: 1, step: 0.01, rebuild: true },
  'legs.hindX': { label: '몸통에서 뒷다리까지 (m)', min: 0, max: 1, step: 0.01, rebuild: true },
  'legs.hipY': { label: '다리 붙는 자리 낮추기 (m)', min: -0.3, max: 0.3, step: 0.01, rebuild: true },
  'legs.upper': { label: '위팔과 넓적다리 길이 (m)', min: 0.1, max: 0.6, step: 0.01, rebuild: true },
  'legs.lower': { label: '아래팔 길이 (m)', min: 0.1, max: 0.6, step: 0.01, rebuild: true },
  'legs.frontLead': { label: '앞발 딛는 자리 앞으로 (m)', min: -0.2, max: 0.3, step: 0.005 },
  'legs.hindTrail': { label: '뒷발 딛는 자리 뒤로 (m)', min: -0.2, max: 0.3, step: 0.005 },
  'legs.hindLower': { label: '정강이 길이 (m)', min: 0.1, max: 0.6, step: 0.01, rebuild: true },
  'legs.thickness': { label: '다리 굵기 (m)', min: 0.04, max: 0.3, step: 0.01, rebuild: true },
  'legs.stride': { label: '보폭 (m)', min: 0.05, max: 0.5, step: 0.01 },
  'legs.stepSeconds': { label: '서 있을 때 발 옮기는 시간 (초)', min: 0.03, max: 0.5, step: 0.01 },
  'legs.lift': { label: '발 드는 높이 (m)', min: 0, max: 0.4, step: 0.01 },
  'legs.dutySlow': { label: '느릴 때 발이 땅에 있는 비율', min: 0.5, max: 0.9, step: 0.01 },
  'legs.dutyFast': { label: '빠를 때 발이 땅에 있는 비율', min: 0.5, max: 0.9, step: 0.01 },
  'legs.restSpread': { label: '서 있을 때 앞뒤 발 벌림 (m)', min: 0, max: 0.3, step: 0.01 },
  'legs.sprawl': { label: '다리 옆으로 벌린 모습 (m)', min: 0, max: 0.15, step: 0.01 },
  'legs.halfWidth': { label: '골반 폭의 절반 (m)', min: 0, max: 0.3, step: 0.01 },
  'legs.pelvisDeg': { label: '걸을 때 골반 도는 각 (도)', min: 0, max: 60, step: 1 },
  'legs.airPedal': { label: '공중에서 발 젓는 빠르기 (회/초)', min: 0, max: 5, step: 0.1 },
  'tail.baseLinks': { label: '자르지 못하는 밑동 마디 수', min: 1, max: 6, step: 1, rebuild: true },
  'tail.sections': { label: '꼬리 가시와 불빛 수', min: 0, max: 5, step: 1, rebuild: true },
  'tail.linksPerSection': { label: '구간마다 마디 수', min: 1, max: 4, step: 1, rebuild: true },
  'tail.tipSectionLinks': { label: '맨 끝 구간 마디 수', min: 1, max: 8, step: 1, rebuild: true },
  'tail.linkLength': { label: '마디 하나 길이 (m)', min: 0.05, max: 0.25, step: 0.005, rebuild: true },
  'tail.hipX': { label: '몸통에서 꼬리 밑동까지 뒤쪽 (m)', min: 0, max: 0.8, step: 0.01, rebuild: true },
  'tail.hipY': { label: '꼬리 밑동 높이 (m)', min: -0.2, max: 0.2, step: 0.01, rebuild: true },
  'tail.jointLimitDeg': { label: '마디마다 꺾이는 한계 (도)', min: 5, max: 80, step: 1 },
  'tail.rootUpDeg': { label: '밑동이 위로 도는 한계 (도)', min: 30, max: 165, step: 1 },
  'tail.rootDownDeg': { label: '밑동이 아래로 도는 한계 (도)', min: 0, max: 80, step: 1 },
  'tail.restDownDeg': { label: '쉴 때 밑동 내린 각 (도)', min: -40, max: 80, step: 1 },
  'tail.restCurlDeg': { label: '쉴 때 마디마다 말린 각 (도)', min: -20, max: 30, step: 0.5 },
  'tail.swayDeg': { label: '쉴 때 살랑이는 폭 (도)', min: 0, max: 20, step: 0.5 },
  'tail.swayHz': { label: '쉴 때 살랑이는 빠르기 (Hz)', min: 0, max: 4, step: 0.1 },
  'tail.swayLag': { label: '쉴 때 물결 S자 정도 (rad)', min: 0, max: 2, step: 0.05 },
  'tail.rootHz': { label: '밑동 따라가는 빠르기 (Hz)', min: 0.3, max: 20, step: 0.1 },
  'tail.tipHz': { label: '꼬리 끝 따라가는 빠르기 (Hz)', min: 0.3, max: 20, step: 0.1 },
  'tail.followDamping': { label: '멈출 때 끝 넘어감 줄이기', min: 0.1, max: 2, step: 0.05 },
  'tail.followResponse': { label: '꼬리 출발 반응 (0이면 천천히)', min: -1, max: 3, step: 0.1 },
  'tail.maxSpinDeg': { label: '마디 도는 빠르기 상한 (도/초)', min: 90, max: 5000, step: 10 },
  'tail.walkRaiseDeg': { label: '걸을 때 밑동 들기 (도)', min: -30, max: 60, step: 1 },
  'tail.walkWaveDeg': { label: '걸을 때 물결 폭 (도)', min: 0, max: 20, step: 0.5 },
  'tail.walkWaveLag': { label: '걸을 때 물결 S자 정도 (rad)', min: 0, max: 2, step: 0.05 },
  'tail.walkWaveRate': { label: '한 걸음에 지나가는 물결 수', min: 0.25, max: 2, step: 0.25 },
  'tail.dragDeg': { label: '움직일 때 뒤로 휨 (도/m/s)', min: 0, max: 5, step: 0.05 },
  'tail.bendMaxDeg': { label: '뒤로 휨 상한 (도)', min: 0, max: 30, step: 0.5 },
  'tail.loose': { label: '무언가 노릴 때 물결 비율', min: 0, max: 1, step: 0.05 },
  'mouse.relative': { label: '마우스 커서 잠그기' },
  'mouse.sensitivity': { label: '잠근 커서 감도', min: 0.2, max: 4, step: 0.05 },
  'auto.attackSpeed': { label: '공격 전체 빠르기 배율', min: 0.3, max: 3, step: 0.05 },
  'auto.lashSpeed': { label: '1타 빠르기 배율', min: 0.5, max: 2, step: 0.05 },
  'auto.lashHoldSeconds': { label: '1타 웅크린 채 멈춤 (초)', min: 0, max: 0.4, step: 0.05 },
  'auto.strikePower': { label: '공격 중 꼬리 따라오는 빠르기 배율', min: 0.5, max: 5, step: 0.1 },
  'auto.lungeScale': { label: '공격할 때 앞으로 나가는 배율', min: 0, max: 3, step: 0.1 },
  'auto.attackSteer': { label: '공격 중 이동 키 받는 비율', min: 0, max: 1, step: 0.05 },
  'auto.bufferSeconds': { label: '미리 누른 공격 키 기억 (초)', min: 0, max: 1, step: 0.05 },
  'auto.againSeconds': { label: '친 뒤 다시 휘두를 때까지 (초)', min: 0, max: 1, step: 0.05 },
  'auto.leaveSeconds': { label: '친 뒤 물러날 수 있을 때까지 (초)', min: 0, max: 1, step: 0.05 },
  'auto.hitStopSeconds': { label: '맞힌 순간 멈춤 (히트스톱, 초)', min: 0, max: 0.2, step: 0.01 },
  'auto.hitStopMin': { label: '맞힌 순간 멈춤 최소 (초)', min: 0, max: 0.2, step: 0.01 },
  'auto.hitStopMax': { label: '맞힌 순간 멈춤 최대 (초)', min: 0, max: 0.4, step: 0.01 },
  'auto.heavyHitFrom': { label: '이 세기부터 화면 흔들기', min: 0.1, max: 5, step: 0.1 },
  'auto.reachFactor': { label: '잡으러 뻗는 거리 (꼬리 길이 배)', min: 0.5, max: 3, step: 0.05 },
  'auto.behindPenalty': { label: '등 뒤 대상은 더 멀게 (m)', min: 0, max: 3, step: 0.05 },
  'auto.switchMargin': { label: '노릴 대상 바꾸는 여유 (m)', min: 0, max: 2, step: 0.05 },
  'auto.carryBack': { label: '들 때 꼬리 끝 뒤쪽 (m)', min: -1, max: 1.5, step: 0.05 },
  'auto.carryUp': { label: '들 때 꼬리 끝 높이 (m)', min: 0, max: 1.5, step: 0.05 },
  'hit.minSpeed': { label: '맞히는 꼬리 최소 속도 (m/s)', min: 0.5, max: 20, step: 0.1 },
  'hit.power': { label: '물건 튕기는 세기 (배)', min: 0, max: 3, step: 0.05 },
  'hit.maxLaunch': { label: '물건 튕기는 속도 상한 (m/s)', min: 1, max: 20, step: 0.5 },
  'hit.lift': { label: '물건 위로 튕기는 비율', min: 0, max: 2, step: 0.05 },
  'hit.pushMass': { label: '이보다 무거우면 덜 튕김 (kg)', min: 0.1, max: 5, step: 0.1 },
  'hit.cooldownSeconds': { label: '같은 물건 다시 칠 때까지 (초)', min: 0.05, max: 1, step: 0.05 },
  'hit.minTailLength': { label: '자른 꼬리 판정 최소 길이 (m)', min: 0, max: 1.2, step: 0.01 },
  'fang.front': { label: '무는 판정 앞 끝 (m)', min: 0.3, max: 2, step: 0.01 },
  'fang.back': { label: '무는 판정 뒤 끝 (m)', min: 0, max: 1, step: 0.01 },
  'fang.top': { label: '무는 판정 위 끝 (발에서 m)', min: 0.3, max: 2, step: 0.01 },
  'fang.bottom': { label: '무는 판정 아래 끝 (발에서 m)', min: 0, max: 1, step: 0.01 },
  'fang.strength': { label: '한 번 무는 피해 (꼬리 최대의 배)', min: 0, max: 3, step: 0.05 },
  'fang.push': { label: '문 상대 밀어내기 (꼬리 최대의 배)', min: 0, max: 2, step: 0.05 },
  'cut.needGauge': { label: '자르려면 꼬리 게이지 필요' },
  'cut.holdSeconds': { label: 'Q 길게 눌러 자르는 시간 (초)', min: 0.1, max: 3, step: 0.1 },
  'cut.rewindSeconds': { label: '자른 뒤 회귀까지 (초)', min: 0.2, max: 5, step: 0.1 },
  'cut.irisSeconds': { label: '자른 뒤 동그란 암전 (초)', min: 0, max: 2, step: 0.05 },
  'cut.crisisSlow': { label: '위기 때 세상이 흐르는 빠르기', min: 0.1, max: 1, step: 0.05 },
  'cut.crisisEaseSeconds': { label: '위기 때 느려지는 시간 (초)', min: 0, max: 1, step: 0.05 },
  'cut.vignette': { label: '쓰러진 순간 화면 가장자리 어둡기', min: 0, max: 1, step: 0.05 },
  'cut.sightStart': { label: '쓰러진 순간 시야 (화면 비율)', min: 0.3, max: 1.5, step: 0.05 },
  'cut.sightEnd': { label: '탈락 직전 시야 반지름 (m)', min: 0.5, max: 6, step: 0.1 },
  'cut.spareFirstDown': { label: '처음 쓰러지면 탈락 없음' },
  'cut.fadeSeconds': { label: '회귀 전 어두워지는 시간 (초)', min: 0, max: 3, step: 0.05 },
  'cut.darkSeconds': { label: '회귀 뒤 깜깜한 시간 (초)', min: 0, max: 3, step: 0.05 },
  'cut.wakeSeconds': { label: '눈 다 뜰 때까지 (초)', min: 0, max: 5, step: 0.1 },
  'cut.blinks': { label: '눈 꿈뻑이는 횟수', min: 0, max: 4, step: 1 },
  'cut.peek': { label: '꿈뻑일 때 눈 뜨는 정도', min: 0.05, max: 0.8, step: 0.01 },
  'cut.wakeAfterOpening': { label: '오프닝 뒤 눈 뜨며 시작' },
  'recall.enabled': { label: '잔상 골라 돌아가기 사용' },
  'recall.nearSeconds': { label: '가까운 잔상은 몇 초 전', min: 1, max: 60, step: 1 },
  'recall.middleSeconds': { label: '가운데 잔상은 몇 초 전', min: 1, max: 90, step: 1 },
  'recall.farSeconds': { label: '먼 잔상은 몇 초 전', min: 1, max: 120, step: 1 },
  'recall.oncePerGhost': { label: '잔상마다 한 번씩만 쓰기' },
  'recall.chooseSeconds': { label: '잔상을 고르는 시간 (초)', min: 1, max: 15, step: 0.5 },
  'recall.firstWaits': { label: '처음에는 고를 때까지 기다리기' },
  'recall.leadSeconds': { label: '닿기 몇 초 전에 멈출지 (초)', min: 0, max: 0.2, step: 0.01 },
  'recall.slow': { label: '고르는 동안 세상 빠르기', min: 0, max: 0.1, step: 0.005 },
  'recall.lockSeconds': { label: '위기 직후 키 안 받기 (초)', min: 0, max: 2, step: 0.05 },
  'recall.previewSeconds': { label: '잔상까지 달려 보이는 시간 (초)', min: 0.05, max: 2, step: 0.05 },
  'recall.returnSeconds': { label: '10초를 되감는 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'recall.safeSeconds': { label: '돌아온 뒤 안 다치는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'recall.easeSeconds': { label: '돌아온 뒤 느린 시간 (초)', min: 0, max: 2, step: 0.05 },
  'recall.downSeconds': { label: '쓰러진 뒤 탈락까지 (초)', min: 0.5, max: 10, step: 0.5 },
  'recall.zoom': { label: '위기에 화면 배율', min: 0.6, max: 1, step: 0.01 },
  'recall.tickVolume': { label: '고르는 동안 째깍 소리 크기', min: 0, max: 1, step: 0.05 },
  'talk.talkRange': { label: '말 거는 가로 거리 (m)', min: 0.3, max: 4, step: 0.05 },
  'talk.talkHeight': { label: '말 거는 위쪽 거리 (m)', min: 0.3, max: 4, step: 0.05 },
  'talk.talkBelow': { label: '말 거는 아래쪽 거리 (m)', min: 0, max: 2, step: 0.05 },
  'talk.lineHoldSeconds': { label: '대사를 넘길 수 있을 때까지 (초)', min: 0, max: 2, step: 0.05 },
  'talk.repeatLines': { label: '들은 대사도 다시 띄우기' },
  'duel.toriHealth': { label: '토리 체력', min: 1, max: 500, step: 1, rebuild: true },
  'duel.firstFightHealth': { label: '첫 전투에서 토리 체력 (배)', min: 0.5, max: 3, step: 0.05, rebuild: true },
  'duel.regenPerSecond': { label: '1초에 차는 토리 체력', min: 0, max: 20, step: 0.5 },
  'duel.startSeconds': { label: '벽 닫히고 싸움 시작까지 (초)', min: 0, max: 5, step: 0.1 },
  'duel.wallHeight': { label: '결투장 벽 높이 (m)', min: 1, max: 10, step: 0.1, rebuild: true },
  'duel.damagePerSpeed': { label: '꼬리 피해 (속도 1m/s마다)', min: 0, max: 10, step: 0.1 },
  'duel.maxDamage': { label: '꼬리 한 번 피해 상한', min: 1, max: 100, step: 1 },
  'duel.strikePush': { label: '상대 밀리기 (꼬리 속도의 배)', min: 0, max: 2, step: 0.05 },
  'duel.maxPush': { label: '상대 밀리는 속도 상한 (m/s)', min: 0, max: 15, step: 0.1 },
  'duel.strikeCooldownSeconds': { label: '같은 상대 다시 칠 때까지 (초)', min: 0.05, max: 1.5, step: 0.05 },
  'duel.hurtStaggerSeconds': { label: '맞은 토리 못 움직이는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'duel.hurtInvulnSeconds': { label: '맞은 토리 무적 시간 (초)', min: 0, max: 3, step: 0.05 },
  'duel.finishFreezeSeconds': { label: '보스의 마지막 타에 멈춤 (초)', min: 0, max: 1, step: 0.05 },
  'duel.finishSlow': { label: '마지막 타 뒤의 세상 빠르기', min: 0.1, max: 1, step: 0.05 },
  'duel.finishSlowSeconds': { label: '마지막 타 뒤 느린 시간 (초)', min: 0, max: 3, step: 0.1 },
  'duel.finishEaseSeconds': { label: '제 빠르기로 돌아오기 (초)', min: 0.05, max: 2, step: 0.05 },
  'duel.downSeconds': { label: '쓰러진 뒤 탈락까지 (초)', min: 2, max: 30, step: 0.5 },
  'duel.struggleKeys': { label: '좌우 키 번갈아 버둥거리기' },
  'duel.struggleMouse': { label: '마우스 흔들어 버둥거리기' },
  'duel.struggleOneKey': { label: 'E 연타로 버둥거리기' },
  'duel.struggleHoldSeconds': { label: 'E 꾹 눌러 자르는 시간 (초)', min: 0, max: 3, step: 0.05 },
  'duel.struggleMash': { label: 'E 연타로도 자르기' },
  'duel.strugglePerInput': { label: '한 번 누를 때 차는 게이지', min: 0.01, max: 0.5, step: 0.01 },
  'duel.struggleDecay': { label: '가만히 있으면 1초에 주는 게이지', min: 0, max: 2, step: 0.05 },
  'duel.struggleGraceSeconds': { label: '게이지가 줄기 시작할 때까지 (초)', min: 0, max: 2, step: 0.05 },
  'duel.struggleMouseMin': { label: '한 번으로 세는 마우스 흔들기 (m)', min: 0.02, max: 1, step: 0.01 },
  'duel.struggleTwistDeg': { label: '버둥거릴 때 몸 비틀기 (도)', min: 0, max: 40, step: 1 },
  'duel.struggleWiggleDeg': { label: '버둥거릴 때 꼬리 흔드는 폭 (도)', min: 0, max: 35, step: 1 },
  'duel.struggleWiggleSeconds': { label: '버둥거릴 때 꼬리 흔드는 시간 (초)', min: 0.05, max: 1, step: 0.01 },
  'duel.downRollDeg': { label: '쓰러질 때 몸이 도는 각 (도)', min: 0, max: 180, step: 5 },
  'duel.scoreboard': { label: '전광판에 번호 띄우기' },
  'hurt.smallShare': { label: '작은 타로 치는 체력 몫', min: 0.01, max: 1, step: 0.005 },
  'hurt.bigShare': { label: '큰 타로 치는 체력 몫', min: 0.01, max: 1, step: 0.01 },
  'hurt.freezeSmall': { label: '작은 타에 멈추는 시간 (초)', min: 0, max: 0.5, step: 0.01 },
  'hurt.freezeBig': { label: '큰 타에 멈추는 시간 (초)', min: 0, max: 0.5, step: 0.01 },
  'hurt.whiteSeconds': { label: '하얗게 번쩍이는 시간 (초)', min: 0, max: 0.5, step: 0.01 },
  'hurt.tiltDeg': { label: '뒤로 젖혀지는 각 (도)', min: 0, max: 60, step: 1 },
  'hurt.tremble': { label: '맞고 떠는 폭 (m)', min: 0, max: 0.3, step: 0.01 },
  'hurt.smallLook': { label: '작은 타의 젖혀짐과 떨림', min: 0, max: 1, step: 0.05 },
  'hurt.recoverSeconds': { label: '젖혀진 몸이 돌아오기 (초)', min: 0.02, max: 2, step: 0.02 },
  'hurt.blinkSeconds': { label: '무적 동안 깜빡이는 간격 (초)', min: 0, max: 0.5, step: 0.01 },
  'hurt.blinkAlpha': { label: '깜빡일 때 옅은 정도', min: 0, max: 1, step: 0.05 },
  'hurt.shakeSeconds': { label: '맞을 때 화면 흔들림 (초)', min: 0, max: 1, step: 0.01 },
  'hurt.shakeSmall': { label: '작은 타의 화면 흔들림', min: 0, max: 0.05, step: 0.001 },
  'hurt.shakeBig': { label: '큰 타의 화면 흔들림', min: 0, max: 0.05, step: 0.001 },
  'hurt.edgeSeconds': { label: '가장자리 붉은 시간 (초)', min: 0, max: 2, step: 0.05 },
  'hurt.edgeSmall': { label: '작은 타의 가장자리 붉기', min: 0, max: 1, step: 0.05 },
  'hurt.edgeBig': { label: '큰 타의 가장자리 붉기', min: 0, max: 1, step: 0.05 },
  ...OPPONENT_META,
  ...CATERPILLAR_META,
  'scripted.warnSeconds': { label: '떨어뜨리기 전 예고 (초)', min: 0.2, max: 5, step: 0.1 },
  'scripted.aimSpeed': { label: '예고 전 토리 따라오기 (m/s)', min: 0, max: 10, step: 0.1 },
  'scripted.fallAccel': { label: '떨어지는 가속 (m/s²)', min: 2, max: 80, step: 1 },
  'scripted.forceFirst': { label: '처음에는 반드시 깔림' },
  'scripted.foeBacksOff': { label: '예고 중 상대 물러남' },
  'scripted.pinCount': { label: '깔려도 시간이 지나면 탈락' },
  'scripted.repinCuts': { label: '다시 깔리면 자르기' },
  'scripted.retrySeconds': { label: '다시 하기까지 (초)', min: 0.2, max: 5, step: 0.1 },
  'scripted.pinSeconds': { label: '깔려 끌려가는 시간 (초)', min: 0.02, max: 1, step: 0.01 },
  'scripted.lingerSeconds': { label: '빗나간 구조물 남는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'key.pickupRange': { label: '열쇠 얻는 가로 거리 (m)', min: 0.2, max: 3, step: 0.05 },
  'key.pickupHeight': { label: '열쇠 얻는 높이 (m)', min: 0.2, max: 3, step: 0.05 },
  'key.openRange': { label: '문이 열리는 거리 (m)', min: 0.3, max: 5, step: 0.1 },
  'key.dropUp': { label: '열쇠가 튀어 오르는 빠르기 (m/s)', min: 0, max: 8, step: 0.1 },
  'key.dropGravity': { label: '열쇠가 떨어지는 빠르기 (m/s²)', min: 4, max: 60, step: 1 },
  'key.dropBounce': { label: '열쇠가 바닥에서 되튀는 정도', min: 0, max: 0.8, step: 0.05 },
  'key.dropSide': { label: '열쇠가 토리 쪽으로 가는 거리 (m)', min: 0, max: 3, step: 0.1 },
  'lift.speed': { label: '리프트 빠르기 (m/s)', min: 0.5, max: 10, step: 0.1 },
  'lift.easeSeconds': { label: '리프트 출발과 멈춤의 부드러움 (초)', min: 0, max: 1.5, step: 0.05 },
  'lift.departSeconds': { label: '올라선 뒤 리프트가 떠나는 때 (초)', min: 0, max: 3, step: 0.1 },
  'lift.wonDepartSeconds': { label: '이긴 뒤 온 리프트가 떠나는 때 (초)', min: 0, max: 5, step: 0.1 },
  'lift.callReach': { label: '리프트를 부르는 승강장 폭 (m)', min: 0, max: 3, step: 0.1 },
  'guard.noticeRange': { label: '밀치기 예고 시작 거리 (m)', min: 0.3, max: 5, step: 0.05 },
  'guard.windupSeconds': { label: '밀치기 예고 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'guard.shoveReach': { label: '밀치기가 닿는 거리 (m)', min: 0.3, max: 5, step: 0.05 },
  'guard.shovePush': { label: '밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.5 },
  'guard.shoveLift': { label: '밀려나며 튀는 속도 (m/s)', min: 0, max: 10, step: 0.5 },
  'guard.recoverSeconds': { label: '밀친 뒤 쉬는 시간 (초)', min: 0, max: 5, step: 0.05 },
  'guard.flashSeconds': { label: '맞았을 때 번쩍임 (초)', min: 0, max: 1, step: 0.01 },
  'guard.armor': { label: '쉬는 틈에만 맞기 (방어구)' },
  'guard.blockPush': { label: '꼬리 튕길 때 토리 밀림 (m/s)', min: 0, max: 10, step: 0.1 },
  'guard.blockFlashSeconds': { label: '꼬리 튕길 때 번쩍임 (초)', min: 0, max: 1, step: 0.01 },
  'guard.blockStrength': { label: '꼬리 튕길 때 멈춤 세기', min: 0, max: 3, step: 0.05 },
  'guard.sendBack': { label: '밀치기에 맞으면 입구로' },
  'guard.healOnReturn': { label: '입구로 가면 몬스터 체력 회복' },
  'guard.mercySeconds': { label: '맞은 뒤 다시 맞지 않는 시간 (초)', min: 0, max: 3, step: 0.05 },
  'guard.recoilDistance': { label: '작은 몬스터가 맞고 밀리는 거리 (m)', min: 0, max: 2, step: 0.05 },
  'guard.recoilSeconds': { label: '작은 몬스터가 밀리는 시간 (초)', min: 0.02, max: 1, step: 0.01 },
  'guard.staggerSeconds': { label: '작은 몬스터 예고 끊김 쉬는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'guard.wakeSeconds': { label: '앞 몬스터 뒤 다음 공격까지 (초)', min: 0, max: 4, step: 0.05 },
  'foeShield.sight': { label: '토리를 알아보는 거리 (m)', min: 0.5, max: 12, step: 0.1 },
  'foeShield.walkSpeed': { label: '오가는 빠르기 (m/s)', min: 0, max: 5, step: 0.05 },
  'foeShield.chaseSpeed': { label: '다가오는 빠르기 (m/s)', min: 0, max: 5, step: 0.05 },
  'foeShield.pauseSeconds': { label: '구역 끝에서 쉬는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'foeShield.keepGap': { label: '다가와 멈추는 거리 (m)', min: 0.3, max: 3, step: 0.05 },
  'foeShield.turnSeconds': { label: '뒤로 돌아서는 데 걸리는 시간 (초)', min: 0, max: 3, step: 0.05 },
  'foeShield.armorPoints': { label: '목도리 칸 (앞에서 튕기는 횟수)', min: 0, max: 10, step: 1, rebuild: true },
  'foeShield.cooldownSeconds': { label: '쉬고 나서 다시 예고하기까지 (초)', min: 0, max: 4, step: 0.05 },
  'foeCharge.sight': { label: '토리를 알아보는 거리 (m)', min: 0.5, max: 12, step: 0.1 },
  'foeCharge.walkSpeed': { label: '걷는 빠르기 (m/s)', min: 0, max: 5, step: 0.05 },
  'foeCharge.pauseSeconds': { label: '구역 끝에서 쉬는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'foeCharge.chargeRange': { label: '돌진 예고 시작 거리 (m)', min: 0.5, max: 10, step: 0.1 },
  'foeCharge.minRange': { label: '이보다 가까우면 물러남 (m)', min: 0, max: 5, step: 0.1 },
  'foeCharge.windupSeconds': { label: '돌진 예고 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'foeCharge.chargeSpeed': { label: '돌진 빠르기 (m/s)', min: 1, max: 20, step: 0.5 },
  'foeCharge.chargeDistance': { label: '한 번에 돌진하는 거리 (m)', min: 0.5, max: 12, step: 0.1 },
  'foeCharge.recoverSeconds': { label: '돌진 뒤 헐떡이는 시간 (초)', min: 0, max: 4, step: 0.05 },
  'foeCharge.cooldownSeconds': { label: '다음 돌진까지 (초)', min: 0, max: 5, step: 0.05 },
  'foeCharge.push': { label: '부딪혀 밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.5 },
  'foeCharge.lift': { label: '부딪혀 튀는 속도 (m/s)', min: 0, max: 10, step: 0.5 },
  'foeLeap.sight': { label: '토리를 알아보는 거리 (m)', min: 0.5, max: 12, step: 0.1 },
  'foeLeap.walkSpeed': { label: '걷는 빠르기 (m/s)', min: 0, max: 5, step: 0.05 },
  'foeLeap.pauseSeconds': { label: '구역 끝에서 쉬는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'foeLeap.nearDistance': { label: '이보다 가까우면 물러섬 (m)', min: 0, max: 6, step: 0.1 },
  'foeLeap.farDistance': { label: '이보다 멀면 다가옴 (m)', min: 0.5, max: 10, step: 0.1 },
  'foeLeap.windupSeconds': { label: '웅크리는 예고 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'foeLeap.airSeconds': { label: '뛰어 내리기까지 (초)', min: 0.15, max: 2, step: 0.05 },
  'foeLeap.leapHeight': { label: '뛰는 높이 (m)', min: 0.2, max: 4, step: 0.05 },
  'foeLeap.maxLeap': { label: '한 번에 뛰는 거리 (m)', min: 0.5, max: 8, step: 0.1 },
  'foeLeap.hurtFrom': { label: '뛴 뒤 몸이 닿으면 다치는 때 (비율)', min: 0, max: 1, step: 0.05 },
  'foeLeap.recoverSeconds': { label: '내린 뒤 굳는 시간 (초)', min: 0, max: 4, step: 0.05 },
  'foeLeap.cooldownSeconds': { label: '다음 뛰어들기까지 (초)', min: 0, max: 5, step: 0.05 },
  'foeLeap.push': { label: '맞아 밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.5 },
  'foeLeap.lift': { label: '맞아 튀는 속도 (m/s)', min: 0, max: 10, step: 0.5 },
  'foeSpit.sight': { label: '토리를 알아보는 거리 (m)', min: 0.5, max: 14, step: 0.1 },
  'foeSpit.walkSpeed': { label: '걷는 빠르기 (m/s)', min: 0, max: 5, step: 0.05 },
  'foeSpit.backSpeed': { label: '뒷걸음질 빠르기 (m/s)', min: 0, max: 5, step: 0.05 },
  'foeSpit.pauseSeconds': { label: '구역 끝에서 쉬는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'foeSpit.nearDistance': { label: '이보다 가까우면 뒷걸음질 (m)', min: 0, max: 8, step: 0.1 },
  'foeSpit.farDistance': { label: '이보다 멀면 다가옴 (m)', min: 0.5, max: 12, step: 0.1 },
  'foeSpit.windupSeconds': { label: '목주머니 예고 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'foeSpit.spitSpeed': { label: '침이 날아가는 빠르기 (m/s)', min: 0.5, max: 15, step: 0.5 },
  'foeSpit.spitRange': { label: '침이 날아가는 거리 (m)', min: 1, max: 15, step: 0.5 },
  'foeSpit.spitHeight': { label: '침이 나는 높이 (m)', min: 0.1, max: 1.5, step: 0.05 },
  'foeSpit.spitRadius': { label: '침의 크기 (반지름 m)', min: 0.03, max: 0.5, step: 0.01 },
  'foeSpit.recoverSeconds': { label: '뱉은 뒤 서 있는 시간 (초)', min: 0, max: 3, step: 0.05 },
  'foeSpit.cooldownSeconds': { label: '다음 침까지 (초)', min: 0, max: 6, step: 0.1 },
  'foeSpit.push': { label: '침에 맞아 밀려나는 속도 (m/s)', min: 0, max: 15, step: 0.5 },
  'foeSpit.lift': { label: '침에 맞아 튀는 속도 (m/s)', min: 0, max: 10, step: 0.5 },
  'launcher.intervalSeconds': { label: '쏘는 간격 (초)', min: 0.5, max: 10, step: 0.1 },
  'launcher.windupSeconds': { label: '쏘기 전 예고 (초)', min: 0.1, max: 3, step: 0.05 },
  'launcher.bindSeconds': { label: '장치의 몸에 묶이는 시간 (초)', min: 0.1, max: 6, step: 0.1 },
  'launcher.health': { label: '시들 때까지 치는 횟수', min: 1, max: 10, step: 1 },
  'launcher.bodyWidth': { label: '꼬리에 맞는 폭 (m)', min: 0.1, max: 2, step: 0.05 },
  'launcher.bindWidth': { label: '닿으면 묶이는 폭 (m)', min: 0.1, max: 2, step: 0.05 },
  'launcher.bodyHeight': { label: '뛰어넘어야 하는 키 (m)', min: 0.1, max: 1.3, step: 0.05 },
  'breakable.flashSeconds': { label: '덩굴 벽 맞은 흔들림 (초)', min: 0, max: 1, step: 0.01 },
  'breakable.crateReach': { label: '나무상자 맞는 여유 (m)', min: 0, max: 1.5, step: 0.05 },
  'hint.enabled': { label: '키 그림 띄우기' },
  'hint.range': { label: '공격 키가 뜨는 거리 (m)', min: 0.5, max: 8, step: 0.1 },
  'hint.waitSeconds': { label: '걷기와 점프 키가 뜨기까지 (초)', min: 0, max: 15, step: 0.5 },
  'hint.weaponLift': { label: '무기 위 키 그림 높이 (m)', min: 0.2, max: 2, step: 0.05 },
  'hint.swapSeconds': { label: '막혔을 때 맞는 무기 키 (초)', min: 0, max: 6, step: 0.1 },
  'hint.dashShowAhead': { label: '대시 키가 뜨는 거리 (m)', min: 1, max: 10, step: 0.1 },
  'hint.dashStopAhead': { label: '덫 앞에 멈추는 거리 (m)', min: 0.2, max: 6, step: 0.05 },
  'hint.dashStopSeconds': { label: '덫 앞에 멈추는 시간 (초)', min: 0, max: 3, step: 0.05 },
  ...WEAPON_META,
  'hazard.trapSeconds': { label: '덫에 묶이는 시간 (초)', min: 0.2, max: 6, step: 0.1 },
  'hazard.trapAttackCut': { label: '공격 한 번에 풀리는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'hazard.trapReach': { label: '덫에 걸리는 높이 (m)', min: 0.05, max: 2, step: 0.05 },
  'hazard.hitPush': { label: '바위에 밀려나는 속도 (m/s)', min: 0, max: 10, step: 0.1 },
  'hazard.hitLift': { label: '바위에 튀는 속도 (m/s)', min: 0, max: 8, step: 0.1 },
  'hazard.returnSeconds': { label: '맞고 다시 서기까지 (초)', min: 0.1, max: 3, step: 0.05 },
  'hazard.flashSeconds': { label: '다시 서서 번쩍이는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'hazard.trapStirAhead': { label: '숨은 덫이 들썩이는 거리 (m)', min: 0, max: 6, step: 0.1 },
  'hazard.trapStirShake': { label: '덫이 들썩일 때 화면 흔들림', min: 0, max: 0.02, step: 0.0005 },
  'hazard.vineSway': { label: '덩굴이 바람에 흔들리는 폭 (m)', min: 0, max: 0.15, step: 0.005 },
  'hazard.vineSwayHz': { label: '덩굴이 흔들리는 빠르기 (Hz)', min: 0, max: 2, step: 0.05 },
  'hazard.boulders': { label: '구르는 바위 놓기', rebuild: true },
  'hazard.boulderWarnSeconds': { label: '바위가 구르기 전 흔들림 (초)', min: 0, max: 3, step: 0.05 },
  'hazard.boulderWarnShake': { label: '바위 구르기 직전 화면 흔들림', min: 0, max: 0.03, step: 0.0005 },
  'hazard.boulderRollShake': { label: '바위 구르는 동안 화면 흔들림', min: 0, max: 0.02, step: 0.0005 },
  'hazard.boulderStartShake': { label: '바위가 구르기 시작할 때 흔들림', min: 0, max: 0.03, step: 0.0005 },
  'hazard.boulderHitShare': { label: '바위 판정 크기 (그림에 견준 비율)', min: 0.3, max: 1, step: 0.05 },
  'hazard.rockStartShake': { label: '바위 조각이 떨어질 때 흔들림', min: 0, max: 0.03, step: 0.0005 },
  'hazard.rockAhead': { label: '바위 조각이 떨어지는 거리 (m)', min: 1, max: 10, step: 0.1 },
  'hazard.startShakeSeconds': { label: '움직이기 시작할 때 흔들림 (초)', min: 0, max: 1, step: 0.05 },
  'road.health': { label: '길에서 맞아도 되는 횟수', min: 0, max: 20, step: 1 },
  'road.guardDamage': { label: '밀치기에 깎이는 양', min: 0, max: 20, step: 1 },
  'road.boulderDamageShare': { label: '바위에 깎이는 체력 (전체에 견준 비율)', min: 0, max: 1, step: 0.05 },
  'road.rockDamage': { label: '바위 조각에 깎이는 양', min: 0, max: 20, step: 1 },
  'road.vineDamage': { label: '날아온 덩굴에 깎이는 양', min: 0, max: 20, step: 1 },
  'road.pitDamage': { label: '구덩이에 깎이는 양', min: 0, max: 20, step: 1 },
  'road.pitSafeMargin': { label: '구덩이 끝에서 돌아갈 자리까지 (m)', min: 0.3, max: 4, step: 0.1 },
  'road.cutWhenDown': { label: '쓰러지면 연타로 자르기' },
  'bridge.rewindOnFall': { label: '빠지면 무너지고 회귀' },
  'bridge.keepGauge': { label: '회귀해도 꼬리 게이지 그대로' },
  'bridge.sceneSeconds': { label: '무너지는 장면 길이 (초)', min: 0.5, max: 10, step: 0.1 },
  'bridge.darkSeconds': { label: '장면 끝 어두워지기 (초)', min: 0, max: 3, step: 0.05 },
  'bridge.crumbleDelaySeconds': { label: '조각이 떨어지기까지 (초)', min: 0, max: 2, step: 0.05 },
  'bridge.pieceGravity': { label: '다리 조각 무게 (m/s²)', min: 1, max: 40, step: 0.5 },
  'bridge.shake': { label: '무너질 때 흔들림', min: 0, max: 0.03, step: 0.001 },
  'crisis.enabled': { label: '붉은 화면과 상대의 금' },
  'crisis.warnBelow': { label: '화면이 붉어지는 체력 비율', min: 0, max: 1, step: 0.05 },
  'crisis.dangerBelow': { label: '붉음이 짙어지는 체력 비율', min: 0, max: 1, step: 0.05 },
  'crisis.foeWornBelow': { label: '상대에 금 1단계 체력 비율', min: 0, max: 1, step: 0.01 },
  'crisis.foeBrokenBelow': { label: '상대에 금 2단계 체력 비율', min: 0, max: 1, step: 0.01 },
  'tailGauge.smallGuard': { label: '작은 경비 몬스터를 맞힐 때', min: 0, max: 1, step: 0.01 },
  'tailGauge.bigGuard': { label: '큰 경비 몬스터를 맞힐 때', min: 0, max: 1, step: 0.01 },
  'tailGauge.firstFight': { label: '첫 전투 상대를 맞힐 때', min: 0, max: 1, step: 0.01 },
  'tailGauge.boss': { label: '보스를 맞힐 때', min: 0, max: 1, step: 0.01 },
  'tailGauge.crate': { label: '나무상자를 맞힐 때', min: 0, max: 1, step: 0.01 },
  'tailGauge.scarecrow': { label: '허수아비를 맞힐 때', min: 0, max: 1, step: 0.01 },
  'tailGauge.byDamage': { label: '깎은 체력만큼 더 차기 (배)', min: 0, max: 3, step: 0.1 },
  'scarecrow.swayDeg': { label: '맞으면 기우는 각 (도)', min: 0, max: 40, step: 1 },
  'scarecrow.swayHz': { label: '흔들리는 빠르기 (Hz)', min: 0.3, max: 5, step: 0.1 },
  'scarecrow.swayDamping': { label: '흔들림이 잦아드는 정도', min: 0, max: 1, step: 0.01 },
  'scarecrow.reach': { label: '꼬리가 닿는 여유 (m)', min: 0, max: 1, step: 0.05 },
  'soul.perMote': { label: '빛 한 줄기가 채우는 양', min: 0.01, max: 0.5, step: 0.01 },
  'soul.minMotes': { label: '한 번에 나오는 줄기 수 (최소)', min: 1, max: 10, step: 1 },
  'soul.maxMotes': { label: '한 번에 나오는 줄기 수 (최대)', min: 1, max: 12, step: 1 },
  'soul.burstSpeed': { label: '튀어 나오는 빠르기 (m/s)', min: 0, max: 8, step: 0.1 },
  'soul.lingerSeconds': { label: '떠 있다가 꺾이기까지 (초)', min: 0, max: 1, step: 0.01 },
  'soul.accel': { label: '토리 쪽으로 빨라지는 정도 (m/s²)', min: 1, max: 100, step: 1 },
  'soul.maxSpeed': { label: '가장 빠른 빠르기 (m/s)', min: 1, max: 40, step: 0.5 },
  'soul.steer': { label: '토리 쪽으로 꺾이는 정도', min: 0.5, max: 30, step: 0.5 },
  'soul.catchRadius': { label: '흡수되는 거리 (m)', min: 0.05, max: 1, step: 0.01 },
  'soul.fadeSeconds': { label: '안 쓰이는 빛이 사라지는 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'ground.friction': { label: '물건의 바닥 마찰', min: 0, max: 2, step: 0.01 },
  'ground.slipperyAccel': { label: '미끄러운 바닥 가속 배율', min: 0.02, max: 1, step: 0.02 },
  'ground.slipperyDecel': { label: '미끄러운 바닥 감속 배율', min: 0.02, max: 1, step: 0.02 },
  'props.density': { label: '밀도 (kg/m²)', min: 0.1, max: 10, step: 0.1 },
  'props.friction': { label: '마찰', min: 0, max: 2, step: 0.01 },
  'props.restitution': { label: '튕김 (탄성)', min: 0, max: 1, step: 0.01 },
  'camera.followSeconds': { label: '가로로 따라붙는 시간 (초)', min: 0, max: 1, step: 0.01 },
  'camera.followSecondsY': { label: '세로로 따라붙는 시간 (초)', min: 0, max: 1, step: 0.01 },
  'camera.lookAhead': { label: '가는 쪽 더 보여 주기 (m)', min: 0, max: 4, step: 0.1 },
  'camera.lookSeconds': { label: '돌아서면 보는 쪽 넘기기 (초)', min: 0, max: 2, step: 0.05 },
  'camera.offsetY': { label: '토리 위쪽 더 보여 주기 (m)', min: -2, max: 3, step: 0.1 },
  'camera.anchorX': { label: '토리 가로 자리 (화면 비율)', min: 0.1, max: 0.9, step: 0.05 },
  'camera.confine': { label: '그림 끝에서 화면 멈추기' },
  'camera.confineMinWidth': { label: '따라 올라갈 그림 최소 폭 (m)', min: 0, max: 6, step: 0.1 },
  'camera.holdInAir': { label: '공중에서 화면 높이 붙잡기' },
  'camera.airTopMargin': { label: '공중에서 화면 위 끝 여유 (m)', min: 0, max: 5, step: 0.1 },
  'camera.airBottomMargin': { label: '떨어질 때 화면 아래 끝 여유 (m)', min: 0, max: 1.25, step: 0.05 },
  'camera.arenaFixed': { label: '보스전에서 화면 고정하기' },
  'camera.arenaFloor': { label: '보스전 화면의 바닥 아래 높이 (px)', min: 0, max: 200, step: 5 },
  'entrance.fadeOutSeconds': { label: '어두워지는 시간 (초)', min: 0, max: 3, step: 0.05 },
  'entrance.passageSeconds': { label: '통로를 걷는 시간 (초)', min: 0, max: 8, step: 0.1 },
  'entrance.fadeInSeconds': { label: '결투장이 드러나는 시간 (초)', min: 0, max: 6, step: 0.05 },
  'entrance.walkSeconds': { label: '옆문에서 걸어 나오는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'entrance.walkPace': { label: '옆문에서 걸어 나오는 빠르기 (배)', min: 0.1, max: 1, step: 0.02 },
  'entrance.quickOutSeconds': { label: '다시 볼 때 어두워지는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'entrance.quickPassageSeconds': { label: '다시 볼 때 통로 시간 (초)', min: 0, max: 4, step: 0.05 },
  'entrance.quickInSeconds': { label: '다시 볼 때 드러나는 시간 (초)', min: 0, max: 4, step: 0.05 },
  'entrance.skipSeconds': { label: '통로를 넘길 때 남는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'entrance.crowdGate': { label: '문이 열렸을 때 관중 소리', min: 0, max: 1, step: 0.05 },
  'entrance.crowdStart': { label: '통로 처음의 관중 소리', min: 0, max: 1, step: 0.05 },
  'entrance.crowdPeak': { label: '통로 끝의 관중 소리', min: 0, max: 1, step: 0.05 },
  'entrance.crowdFight': { label: '보스전 동안 관중 소리', min: 0, max: 1, step: 0.05 },
  'sceneChange.fadeOutSeconds': { label: '어두워지는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'sceneChange.fadeInSeconds': { label: '밝아지는 시간 (초)', min: 0, max: 2, step: 0.05 },
  'sceneChange.margin': { label: '끊기는 선 넘는 거리 (m)', min: 0, max: 1, step: 0.05 },
  'physics.gravity': { label: '중력 (m/s²)', min: 0, max: 30, step: 0.01 },
  'physics.solverIterations': { label: '물리 계산 반복 횟수', min: 1, max: 64, step: 1 },
  'physics.maxStepsPerFrame': { label: '한 프레임에 최대 계산 횟수', min: 1, max: 10, step: 1 },
  'view.interpolate': { label: '프레임 사이 부드럽게 그리기' },
  'view.backdrop': { label: '배경 그림 보이기' },
  'view.backdropShade': { label: '배경 밝기 (배)', min: 0.1, max: 1, step: 0.05 },
  'view.arenaShade': { label: '보스전 뒤 기계의 밝기 (배)', min: 0.1, max: 1, step: 0.05 },
  'intro.enabled': { label: '오프닝 뒤 줌과 속말 띠' },
  'intro.zoom': { label: '첫 화면 당기기 (배)', min: 1, max: 3, step: 0.05 },
  'intro.zoomOutAfter': { label: '넓히기 시작하는 거리 (m)', min: 0, max: 60, step: 0.5 },
  'intro.zoomOutSeconds': { label: '넓히는 시간 (초)', min: 0.1, max: 5, step: 0.1 },
  'intro.captionDelay': { label: '속말이 뜨기까지 (초)', min: 0, max: 10, step: 0.1 },
  'intro.captionSeconds': { label: '속말이 머무는 시간 (초)', min: 0.5, max: 15, step: 0.5 },
  'intro.captionFadeSeconds': { label: '속말 나타나고 사라짐 (초)', min: 0, max: 3, step: 0.1 },
  'intro.lineSeconds': { label: '다음 속말이 머무는 시간 (초)', min: 0.5, max: 10, step: 0.1 },
  'intro.lineEvery': { label: '다음 속말까지 걷는 거리 (m)', min: 0, max: 20, step: 0.5 },
  'intro.blurSeconds': { label: '눈 뜰 때 흐림이 걷히는 시간 (초)', min: 0, max: 8, step: 0.1 },
  'intro.blurPx': { label: '눈 뜰 때 흐림 (px)', min: 0, max: 30, step: 1 },
  'intro.swayPx': { label: '눈 뜰 때 흔들리는 폭 (px)', min: 0, max: 40, step: 1 },
  'intro.swayDegrees': { label: '눈 뜰 때 기우는 각 (도)', min: 0, max: 5, step: 0.1 },
  'intro.swayHz': { label: '눈 뜰 때 1초에 흔들리는 횟수', min: 0.1, max: 3, step: 0.05 },
  'rewindScene.enabled': { label: '꼬리 자른 뒤 회귀 연출' },
  'rewindScene.videoRate': { label: '가위 영상 빠르기 (배)', min: 0.5, max: 4, step: 0.1 },
  'rewindScene.cutAt': { label: '섬광이 터지는 영상 시점 (초)', min: 0, max: 5, step: 0.1 },
  'rewindScene.volume': { label: '가위 영상 소리 크기', min: 0, max: 1, step: 0.05 },
  'rewindScene.flashInSeconds': { label: '섬광이 차는 시간 (초)', min: 0.1, max: 5, step: 0.1 },
  'rewindScene.flashOutSeconds': { label: '섬광이 걷히는 시간 (초)', min: 0.1, max: 8, step: 0.1 },
  'rewindScene.holdSeconds': { label: '꼬리 끝을 비추고 머무는 시간 (초)', min: 0, max: 5, step: 0.1 },
  'rewindScene.blurPx': { label: '회귀 연출 흐림 (px)', min: 0, max: 30, step: 1 },
  'rewindScene.swayPx': { label: '회귀 연출 흔들리는 폭 (px)', min: 0, max: 40, step: 1 },
  'rewindScene.swayDegrees': { label: '회귀 연출 기우는 각 (도)', min: 0, max: 5, step: 0.1 },
  'rewindScene.swayHz': { label: '회귀 연출 1초에 흔들리는 횟수', min: 0.1, max: 3, step: 0.05 },
  'rewindScene.zoom': { label: '꼬리 끝 당겨 비추기 (배)', min: 1, max: 5, step: 0.1 },
  'rewindScene.tipBehind': { label: '잘린 꼬리 끝이 떨어진 거리 (m)', min: 0, max: 2, step: 0.05 },
  'rewindScene.tipFallShare': { label: '꼬리 끝이 떨어지는 몫 (0~1)', min: 0.05, max: 1, step: 0.05 },
  'rewindScene.tickVolume': { label: '째깍 소리 크기', min: 0, max: 1, step: 0.05 },
  'rewindScene.tickFadeSeconds': { label: '째깍 소리 잦아드는 시간 (초)', min: 0.1, max: 5, step: 0.1 },
  'rewindScene.captions': { label: '회귀 뒤 검은 화면의 글' },
  'rewindScene.giftAfterSeconds': { label: '첫 위기 뒤 장면까지 (초)', min: 0, max: 5, step: 0.1 },
  'rewindScene.giftFadeInSeconds': { label: '첫 위기의 글이 덮이는 시간 (초)', min: 0, max: 3, step: 0.1 },
  'rewindScene.giftFadeOutSeconds': { label: '첫 위기의 글이 걷히는 시간 (초)', min: 0, max: 3, step: 0.1 },
  'bridgeLook.enabled': { label: '#3 다리 비추기' },
  'bridgeLook.moveSeconds': { label: '다리로 옮겨 가는 시간 (초)', min: 0.2, max: 4, step: 0.1 },
  'bridgeLook.carryOver': { label: '비춘 뒤 다리 너머로 넘기기' },
  'bridgeLook.holdSeconds': { label: '다리를 비추는 시간 (초)', min: 0, max: 6, step: 0.1 },
  'fangLook.enabled': { label: '보라 덤불 앞에서 독니 비추기' },
  'fangLook.moveSeconds': { label: '독니로 옮겨 가는 시간 (초)', min: 0.2, max: 4, step: 0.1 },
  'fangLook.holdSeconds': { label: '독니를 비추는 시간 (초)', min: 0, max: 6, step: 0.1 },
  'fangLook.stillSeconds': { label: '뚜껑 위에서 내려다보기 전 (초)', min: 0, max: 3, step: 0.1 },
  'fangLook.lidDepth': { label: '뚜껑 밑으로 보여 주는 깊이 (m)', min: 1, max: 4, step: 0.1 },
  'trapScene.enabled': { label: '#2 첫 덩굴 연출' },
  'trapScene.zoom': { label: '토리에게 다가간 배율', min: 1, max: 3.5, step: 0.05 },
  'trapScene.zoomSeconds': { label: '다가가는 시간 (초)', min: 0.1, max: 3, step: 0.05 },
  'trapScene.quakeSeconds': { label: '땅이 울리는 시간 (초)', min: 0, max: 4, step: 0.1 },
  'trapScene.quakeShake': { label: '땅이 울릴 때 흔들림', min: 0, max: 0.04, step: 0.001 },
  'trapScene.panSeconds': { label: '바위로 옮겨 가는 시간 (초)', min: 0.2, max: 4, step: 0.1 },
  'trapScene.lookZoom': { label: '바위를 비추는 배율', min: 1, max: 3, step: 0.05 },
  'trapScene.holdSeconds': { label: '바위를 비추고 기다림 (초)', min: 0, max: 3, step: 0.1 },
  'trapScene.rollMaxSeconds': { label: '바위를 따라가는 최대 (초)', min: 1, max: 12, step: 0.5 },
  'trapScene.backSeconds': { label: '다시 넓어지는 시간 (초)', min: 0.1, max: 3, step: 0.1 },
  'trapScene.hitRed': { label: '바위에 맞을 때 붉은 빛', min: 0, max: 1, step: 0.05 },
  'trapScene.hitRedSeconds': { label: '붉은 빛이 걷히는 시간 (초)', min: 0.1, max: 3, step: 0.1 },
  'naruBomb.enabled': { label: '#4 나루 폭탄 연출' },
  'naruBomb.panSeconds': { label: '문으로 옮겨 가는 시간 (초)', min: 0.2, max: 3, step: 0.1 },
  'naruBomb.zoom': { label: '문을 당긴 배율', min: 1, max: 3, step: 0.05 },
  'naruBomb.holdSeconds': { label: '터진 뒤 비추는 시간 (초)', min: 0.2, max: 5, step: 0.1 },
  'naruBomb.backSeconds': { label: '토리에게 돌아오는 시간 (초)', min: 0.2, max: 3, step: 0.1 },
  'naruBomb.shake': { label: '터질 때 화면 흔들림', min: 0, max: 0.05, step: 0.001 },
  'factoryMood.steamMinSeconds': { label: '연기 소리 최소 간격 (초)', min: 0.5, max: 20, step: 0.5 },
  'factoryMood.steamMaxSeconds': { label: '연기 소리 최대 간격 (초)', min: 0.5, max: 30, step: 0.5 },
  'factoryMood.fog': { label: '공장 안개 보이기' },
  'factoryMood.fogAlpha': { label: '안개 짙기', min: 0, max: 1, step: 0.05 },
  'factoryMood.fogInSeconds': { label: '안개가 나타나는 시간 (초)', min: 0.1, max: 8, step: 0.1 },
  'factoryMood.fogShift': { label: '안개가 다가오는 거리 (비율)', min: 0, max: 0.4, step: 0.01 },
  'factoryMood.fogSink': { label: '안개를 땅 아래로 묻는 깊이 (m)', min: -1, max: 2, step: 0.05 },
  'factoryMood.fogWidth': { label: '안개 반쪽의 폭 (비율)', min: 0.2, max: 1.2, step: 0.02 },
  'factoryMood.fightFront': { label: '싸울 때 맨 앞 층 짙기', min: 0, max: 1, step: 0.05 },
  'areaTitle.enabled': { label: '구역 이름 띄우기' },
  'areaTitle.seconds': { label: '이름이 머무는 시간 (초)', min: 0.5, max: 6, step: 0.1 },
  'areaTitle.height': { label: '이름의 높이 (위에서 비율)', min: 0.1, max: 0.9, step: 0.05 },
  'areaTitle.shade': { label: '이름 둘레 어둡기', min: 0, max: 1, step: 0.05 },
  'villageLeaves.enabled': { label: '마을에 나뭇잎 날리기' },
  'villageLeaves.count': { label: '토리 뒤의 잎 수 (장)', min: 0, max: 40, step: 1 },
  'villageLeaves.size': { label: '토리 뒤의 잎 크기 (m)', min: 0.05, max: 1, step: 0.05 },
  'villageLeaves.wind': { label: '잎을 날리는 바람 (m/s)', min: 0, max: 6, step: 0.1 },
  'villageLeaves.alpha': { label: '잎의 짙기', min: 0, max: 1, step: 0.05 },
  'villageLeaves.lifeSeconds': { label: '잎이 떠 있는 시간 (초)', min: 0.5, max: 12, step: 0.1 },
  'villageLeaves.frontCount': { label: '토리 앞의 잎 수 (장)', min: 0, max: 20, step: 1 },
  'villageLeaves.frontSize': { label: '토리 앞의 잎 크기 (m)', min: 0.05, max: 1.5, step: 0.05 },
  'parallax.enabled': { label: '먼 배경 층 보이기' },
  'parallax.far1X': { label: '가장 먼 층 가로 따라감', min: 0, max: 1, step: 0.05 },
  'parallax.far1Y': { label: '가장 먼 층 세로 따라감', min: 0, max: 1, step: 0.05 },
  'parallax.far2X': { label: '중간 층 가로 따라감', min: 0, max: 1, step: 0.05 },
  'parallax.far2Y': { label: '중간 층 세로 따라감', min: 0, max: 1, step: 0.05 },
  'parallax.far3X': { label: '가까운 층 가로 따라감', min: 0, max: 1, step: 0.05 },
  'parallax.far3Y': { label: '가까운 층 세로 따라감', min: 0, max: 1, step: 0.05 },
  'parallax.anchorX': { label: '구도 맞는 가로 자리 (비율)', min: 0, max: 1, step: 0.05 },
  'parallax.anchorY': { label: '구도 맞는 세로 자리 (비율)', min: 0, max: 1, step: 0.05 },
  'parallax.front': { label: '맨 앞 층 보이기' },
  'parallax.frontScale': { label: '맨 앞 층 크기 (배)', min: 0.5, max: 2, step: 0.05 },
  'parallax.frontDrop': { label: '맨 앞 층 내리기 (화면 높이 비율)', min: -0.3, max: 0.5, step: 0.01 },
  'view.pixelSize': { label: '도트 칸 크기 (px, 0은 끔)', min: 0, max: 12, step: 1 },
  'sound.enabled': { label: '소리 켜기' },
  'sound.volume': { label: '전체 소리 크기', min: 0, max: 1, step: 0.05 },
  'sound.moveVolume': { label: '토리가 움직이는 소리 크기', min: 0, max: 1.5, step: 0.05 },
  'sound.hitVolume': { label: '맞히고 맞는 소리 크기', min: 0, max: 1.5, step: 0.05 },
  'sound.worldVolume': { label: '덫, 장치, 물건 소리 크기', min: 0, max: 1.5, step: 0.05 },
  'sound.musicVolume': { label: '배경음악 크기', min: 0, max: 1.5, step: 0.05 },
  'sound.musicDowned': { label: '쓰러졌을 때 배경음악 줄이기 (배)', min: 0, max: 1, step: 0.05 },
  'sound.musicFadeSeconds': { label: '배경음악이 바뀌는 시간 (초)', min: 0.1, max: 6, step: 0.1 },
  'sound.files': { label: '녹음 파일 사용 (끄면 합성음)' },
  'sound.pitchJitter': { label: '같은 소리 높낮이 흔들기 (%)', min: 0, max: 30, step: 1 },
  'sound.landFrom': { label: '착지 소리가 나는 빠르기 (m/s)', min: 0, max: 12, step: 0.1 },
  'look.headScale': { label: '머리 크기 (배)', min: 0.3, max: 1.5, step: 0.01 },
  'look.legWidth': { label: '다리 굵기 (m)', min: 0.04, max: 0.25, step: 0.01 },
  'look.tailBase': { label: '꼬리 밑동 굵기 (m)', min: 0.08, max: 0.5, step: 0.01 },
  'look.tailTaper': { label: '꼬리 가늘어지는 모양', min: 0.3, max: 2, step: 0.05 },
  'look.spotSize': { label: '비늘 반지름 (m)', min: 0.02, max: 0.1, step: 0.005 },
  'look.outline': { label: '외곽선 두께 (m)', min: 0, max: 0.06, step: 0.005 },
  'look.detail': { label: '그림 해상도 (배)', min: 1, max: 6, step: 0.5 },
  'look.rim': { label: '밝은 테 두께 (m)', min: 0, max: 0.04, step: 0.005 },
  'look.colorBody': color('옆구리 색'),
  'look.colorUpper': color('옆구리 위 밝은 면 색'),
  'look.colorBack': color('등 줄 색'),
  'look.colorBelly': color('배 그늘 색'),
  'look.colorHead': color('머리 색'),
  'look.colorThroat': color('턱 밑 색'),
  'look.colorFarLeg': color('먼 쪽 다리 색'),
  'look.colorTail': color('꼬리 옆면 색'),
  'look.colorOutline': color('외곽선 색'),
  'look.colorRim': color('밝은 테 색'),
  'look.colorSpot': color('켜진 비늘 색'),
  'look.colorSpotCore': color('켜진 비늘 가운데 색'),
  'look.colorSpotRim': color('켜진 비늘 테두리 색'),
  'look.colorSpotOff': color('꺼진 비늘 색'),
  'frames.enabled': { label: '프레임 그림 사용' },
  'frames.walk': { label: '걷기 프레임 사용' },
  'frames.idle': { label: '서 있기 프레임 사용' },
  'frames.air': { label: '공중 프레임 사용' },
  'frames.attack': { label: '공격 프레임 사용' },
  'frames.downed': { label: '쓰러짐 프레임 사용' },
  'frames.pinned': { label: '깔림 프레임 사용' },
  'frames.cutTail': { label: '자른 꼬리도 프레임 사용' },
  'frames.fold': { label: '돌아설 때 가로로 접기' },
  'frames.fps': { label: '걷기 1초에 몇 장', min: 1, max: 30, step: 1 },
  'frames.midBoss': { label: '보라 상대 그림 (끄면 분홍)' },
  'frames.naruIdle': { label: '나루 그림 사용 (끄면 네모)' },
  'frames.naruCenterX': { label: '나루 몸 가운데 (그림 px)', min: 0, max: 537, step: 1 },
  'frames.naruTalk': { label: '말 거는 나루 그림 사용' },
  'frames.naruTalkHeight': { label: '말 거는 나루 높이 (m)', min: 0.5, max: 3, step: 0.05 },
  'frames.naruTalkCenterX': { label: '말 거는 나루 몸 가운데 (px)', min: 0, max: 612, step: 1 },
  'frames.naruTalkFps': { label: '나루 꼬리 들기 1초에 몇 장', min: 1, max: 30, step: 1 },
  'frames.naruTalkMinSeconds': { label: '나루 꼬리 들기 간격 최소 (초)', min: 0.5, max: 30, step: 0.5 },
  'frames.naruTalkMaxSeconds': { label: '나루 꼬리 들기 간격 최대 (초)', min: 0.5, max: 30, step: 0.5 },
  'frames.naruMove': { label: '나루 걷기, 뛰기 그림 사용' },
  'frames.naruMoveCenterX': { label: '걷는 나루 몸 가운데 (px)', min: 0, max: 362, step: 1 },
  'frames.naruWalkFps': { label: '나루 걷기 1초에 몇 장', min: 1, max: 30, step: 1 },
  'frames.naruRunFps': { label: '나루 뛰기 1초에 몇 장', min: 1, max: 30, step: 1 },
  'frames.naruWalkSpeed': { label: '나루 걷기 그림 빠르기 (m/s)', min: 0, max: 3, step: 0.05 },
  'frames.naruMoveFrom': { label: '나루 뛰기 그림 빠르기 (m/s)', min: 0.5, max: 15, step: 0.5 },
  'frames.naruWalkIn': { label: '#2 나루 걸어오는 거리 (m)', min: 0, max: 10, step: 0.5 },
  'frames.naruWalkInSpeed': { label: '#2 나루 걸어오는 빠르기 (m/s)', min: 0.2, max: 5, step: 0.1 },
  'frames.naruRunSpeed': { label: '#2 나루 달려가는 빠르기 (m/s)', min: 1, max: 20, step: 0.5 },
  'frames.naruRunJump': { label: '#2 나루 덩굴 넘는 높이 (m)', min: 0, max: 3, step: 0.1 },
  'frames.walkerArt': { label: '작은 몬스터 새 그림 사용' },
  'frames.chargerHeight': { label: '돌진 몬스터 그림 키 (m)', min: 0.4, max: 1.6, step: 0.05 },
  'frames.leaperHeight': { label: '뛰어들기 몬스터 그림 키 (m)', min: 0.4, max: 1.6, step: 0.05 },
  'frames.walkerCycle': { label: '작은 몬스터 걸음 한 바퀴 (m)', min: 0.1, max: 1.5, step: 0.05 },
  'frames.weaponArt': { label: '무기 그림 사용' },
  'frames.bushArt': { label: '보스 덫 덤불 그림 사용' },
  'frames.wallBushArt': { label: '가시덤불 덤불 그림 사용' },
  'frames.platformArt': { label: '임시 발판을 쇠 발판 그림으로' },
  'frames.platformArtHeight': { label: '쇠 발판 그림 높이 (m)', min: 0.1, max: 1, step: 0.02 },
  'frames.trapBushArt': { label: '길의 덫 덤불 그림 사용' },
  'frames.walkSpeed': { label: '걷기로 보는 빠르기 (m/s)', min: 0, max: 2, step: 0.05 },
  'frames.width': { label: '그림 가로 (m)', min: 0.5, max: 4, step: 0.01 },
  'frames.centerX': { label: '몸통 가운데 (그림 px)', min: 0, max: 868, step: 1 },
  'frames.levelDeg': { label: '그림 숙이기 (도)', min: -15, max: 15, step: 0.1 },
  'frames.footY1': { label: '1번 장 발 줄 (그림 px)', min: 0, max: 425, step: 1 },
  'frames.footY2': { label: '2번 장 발 줄 (그림 px)', min: 0, max: 425, step: 1 },
  'frames.footY3': { label: '3번 장 발 줄 (그림 px)', min: 0, max: 425, step: 1 },
  'frames.footY4': { label: '4번 장 발 줄 (그림 px)', min: 0, max: 425, step: 1 },
  'frames.cutX1': { label: '첫 절단 자리 (그림 px)', min: 1, max: 433, step: 1 },
  'frames.cutX2': { label: '둘째 절단 자리 (그림 px)', min: 1, max: 433, step: 1 },
  'frames.cutX3': { label: '셋째 절단 자리 (그림 px)', min: 1, max: 433, step: 1 },
  'frames.slope': { label: '땅 기울기 따라 돌리기' },
  'frames.backFootX': { label: '뒷발 자리 (그림 px)', min: 0, max: 868, step: 1 },
  'frames.frontFootX': { label: '앞발 자리 (그림 px)', min: 0, max: 868, step: 1 },
  'frames.slopeHz': { label: '땅 기울기 따라가는 빠르기 (Hz)', min: 1, max: 20, step: 0.5 },
  'frames.maxSlopeDeg': { label: '기울기로 보는 한계 (도)', min: 10, max: 80, step: 1 },
  'frames.landSeconds': { label: '뛰고 내려앉을 때 옮기기 (초)', min: 0.02, max: 0.5, step: 0.01 },
  'frames.tiltSeconds': { label: '뛰고 내려앉을 때 돌기 (초)', min: 0.02, max: 1, step: 0.01 },
  'frames.attack1': { label: '1타 프레임 사용' },
  'frames.attack1AllMoves': { label: '무기 공격도 1타 그림' },
  'frames.attack1Fps': { label: '1타 1초에 몇 장', min: 1, max: 30, step: 1 },
  'frames.attack1CenterX': { label: '1타 몸통 가운데 (그림 px)', min: 0, max: 1030, step: 1 },
  'frames.attack1FootY': { label: '1타 발 줄 (그림 px)', min: 0, max: 425, step: 1 },
  'frames.fang': { label: '독니 공격 프레임 사용' },
  'frames.fangFps': { label: '독니 공격 1초에 몇 장', min: 1, max: 30, step: 1 },
};

/** 튜닝 패널의 묶음 이름. 키는 DEFAULTS의 첫 단계 이름이다. */
export const GROUP_LABELS: Record<keyof GameConfig, string> = {
  move: '이동',
  jump: '점프',
  dash: '대시',
  pose: '몸통과 머리 자세',
  torso: '몸통 판정',
  head: '머리 판정',
  legs: '코드로 그린 다리',
  tail: '꼬리 모양과 흔들림',
  mouse: 'A 방식 (마우스)',
  auto: '꼬리 공격',
  hit: '꼬리 타격 판정',
  fang: '독니 공격 (숨은 무기)',
  cut: '꼬리 자르기와 회귀',
  recall: '회귀 (잔상 고르기)',
  talk: '말 걸기',
  duel: '결투 공통',
  hurt: '토리가 맞을 때',
  ...OPPONENT_LABELS,
  ...CATERPILLAR_LABELS,
  scripted: '대본 사건',
  hazard: '덫과 바위',
  road: '길의 체력',
  bridge: '끊긴 다리',
  crisis: '위기 표현 (붉은 화면)',
  tailGauge: '꼬리 게이지',
  scarecrow: '허수아비',
  soul: '영혼 빛',
  key: '열쇠와 열쇠 문',
  lift: '리프트',
  guard: '경비 몬스터',
  foeShield: '방패 몬스터 (목도리)',
  foeCharge: '돌진 몬스터',
  foeLeap: '뛰어들기 몬스터',
  foeSpit: '침 몬스터',
  launcher: '덩굴을 쏘는 장치',
  breakable: '나무상자와 덩굴 벽',
  hint: '조작 안내 (키 그림)',
  ...WEAPON_LABELS,
  ground: '바닥',
  props: '물건',
  camera: '카메라',
  entrance: '보스전 들어서기',
  sceneChange: '장면 전환',
  physics: '물리',
  view: '화면',
  intro: '오프닝 뒤 첫 화면',
  rewindScene: '꼬리 자른 뒤 회귀 연출',
  bridgeLook: '#3 다리 비추기',
  fangLook: '#7 독니 비추기',
  trapScene: '#2 첫 덩굴 연출',
  naruBomb: '#4 나루 폭탄 연출',
  factoryMood: '폐품공장 분위기',
  areaTitle: '구역 이름',
  villageLeaves: '마을 나뭇잎',
  parallax: '패럴랙스 배경',
  sound: '소리',
  look: '코드로 그린 겉모습',
  frames: '프레임 그림',
};

// ---- 경로로 값을 읽고 쓰는 도우미 ----

export type ParamValue = number | boolean;

type Section = Record<string, ParamValue>;

/** 'physics.gravity' 같은 경로 전부 */
export function paramPaths(): string[] {
  return Object.entries(DEFAULTS).flatMap(([group, section]) =>
    Object.keys(section as Section).map((key) => `${group}.${key}`),
  );
}

/** 경로가 가리키는 묶음 객체와 키 */
export function resolveParam(config: GameConfig, path: string): { section: Section; key: string } {
  const [group, key] = path.split('.');
  return { section: config[group as keyof GameConfig] as unknown as Section, key };
}

export function getParam(config: GameConfig, path: string): ParamValue {
  const { section, key } = resolveParam(config, path);
  return section[key];
}

export function setParam(config: GameConfig, path: string, value: ParamValue): void {
  const { section, key } = resolveParam(config, path);
  section[key] = value;
}

export function cloneConfig(config: GameConfig): GameConfig {
  return structuredClone(config);
}
