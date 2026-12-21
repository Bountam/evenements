import React, { useEffect, useRef } from 'react';
import grinchForwardUrl from '../../assets/holiday-chase/grinch-forward.webp';
import grinchLookbackUrl from '../../assets/holiday-chase/grinch-lookback.webp';
import grinchThighUrl from '../../assets/holiday-chase/grinch-thigh.webp';
import grinchFootUrl from '../../assets/holiday-chase/grinch-foot.webp';
import grinchSackUrl from '../../assets/holiday-chase/grinch-sack.webp';
import santaRunUrl from '../../assets/holiday-chase/santa-run.webp';
import santaPickupUrl from '../../assets/holiday-chase/santa-pickup.webp';
import santaFistUrl from '../../assets/holiday-chase/santa-fist.webp';
import santaThighUrl from '../../assets/holiday-chase/santa-thigh.webp';
import santaBootUrl from '../../assets/holiday-chase/santa-boot.webp';
import giftRedGoldUrl from '../../assets/holiday-chase/gift-red-gold.webp';
import giftPineRedUrl from '../../assets/holiday-chase/gift-pine-red.webp';
import giftIceSilverUrl from '../../assets/holiday-chase/gift-ice-silver.webp';
import giftInsertechBoxUrl from '../../assets/holiday-chase/gift-insertech-box.webp';
import giftInsertechLaptopUrl from '../../assets/holiday-chase/gift-insertech-laptop.webp';
import { readStoredRaffle } from '../../utils/raffle';
import {
  FIRST_CHASE_MAX_MS,
  FIRST_CHASE_MIN_MS,
  NEXT_CHASE_MAX_MS,
  NEXT_CHASE_MIN_MS,
  subscribeHolidayChaseTrigger
} from '../../utils/holidayChase';

interface HolidayGrinchChaseProps {
  eventId: string;
}

type GiftKind = 'red-gold' | 'pine-red' | 'ice-silver' | 'insertech-box' | 'insertech-laptop';
type SantaPose = 'run' | 'pickup' | 'fist';
type LegMode = 'run' | 'brake' | 'pickup' | 'fist';
type ParticleKind = 'snow' | 'sparkle' | 'breath' | 'sweat' | 'bang';

interface GiftDropSpec {
  id: number;
  kind: GiftKind;
  dropXRatio: number;
  dropAtSec: number;
  santaArriveSec: number;
  brakeDurSec: number;
  pickupDurSec: number;
  scale: number;
}

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  rot: number;
  vRot: number;
}

interface ChaseRunConfig {
  dir: 1 | -1;
  drops: GiftDropSpec[];
  totalDurationSec: number;
  lastPickedCount: number;
  bouncedFlags: boolean[];
  pickedFlags: boolean[];
  fistBangSpawned: boolean;
  stepTimerSanta: number;
  stepTimerGrinch: number;
  breathTimer: number;
  sweatTimer: number;
}

interface SpriteBank {
  grinchForward: HTMLImageElement;
  grinchLookback: HTMLImageElement;
  grinchThigh: HTMLImageElement;
  grinchFoot: HTMLImageElement;
  sack: HTMLImageElement;
  santaRun: HTMLImageElement;
  santaPickup: HTMLImageElement;
  santaFist: HTMLImageElement;
  santaThigh: HTMLImageElement;
  santaBoot: HTMLImageElement;
  gifts: Record<GiftKind, HTMLImageElement>;
}

const INK = '#3A2618';
const CLASSIC_GIFTS: GiftKind[] = ['red-gold', 'pine-red', 'ice-silver'];

const GRINCH_ENTER_SEC = 0;
const GRINCH_EXIT_SEC = 7.2;
const SANTA_ENTER_SEC = 1.55;
const FIST_DURATION_SEC = 1.08;
const TOTAL_CHASE_SEC = 12.75;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Impossible de charger le sprite ${src}`));
    img.src = src;
  });
}

async function loadSpriteBank(): Promise<SpriteBank> {
  const [
    grinchForward,
    grinchLookback,
    grinchThigh,
    grinchFoot,
    sack,
    santaRun,
    santaPickup,
    santaFist,
    santaThigh,
    santaBoot,
    redGold,
    pineRed,
    iceSilver,
    insertechBox,
    insertechLaptop
  ] = await Promise.all([
    loadImage(grinchForwardUrl),
    loadImage(grinchLookbackUrl),
    loadImage(grinchThighUrl),
    loadImage(grinchFootUrl),
    loadImage(grinchSackUrl),
    loadImage(santaRunUrl),
    loadImage(santaPickupUrl),
    loadImage(santaFistUrl),
    loadImage(santaThighUrl),
    loadImage(santaBootUrl),
    loadImage(giftRedGoldUrl),
    loadImage(giftPineRedUrl),
    loadImage(giftIceSilverUrl),
    loadImage(giftInsertechBoxUrl),
    loadImage(giftInsertechLaptopUrl)
  ]);

  return {
    grinchForward,
    grinchLookback,
    grinchThigh,
    grinchFoot,
    sack,
    santaRun,
    santaPickup,
    santaFist,
    santaThigh,
    santaBoot,
    gifts: {
      'red-gold': redGold,
      'pine-red': pineRed,
      'ice-silver': iceSilver,
      'insertech-box': insertechBox,
      'insertech-laptop': insertechLaptop
    }
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function shuffleGifts(list: GiftKind[]): GiftKind[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createChaseConfig(options?: {
  dir?: 1 | -1;
  heroGift?: 'insertech-laptop' | 'insertech-box';
  deterministic?: boolean;
}): ChaseRunConfig {
  const deterministic = Boolean(options?.deterministic);
  const dir: 1 | -1 = options?.dir ?? (Math.random() < 0.5 ? 1 : -1);
  const classics = deterministic ? [...CLASSIC_GIFTS] : shuffleGifts(CLASSIC_GIFTS);
  const heroGift: GiftKind =
    options?.heroGift ?? (Math.random() < 0.5 ? 'insertech-laptop' : 'insertech-box');

  const jitter = (amount: number) => (deterministic ? 0 : randRange(-amount, amount));
  // Garder les 4 arrêts et le poing levé dans la large zone ouverte (14 % à 62 % en coords écran)
  // sous le Tableau des champions pour ne jamais masquer le texte des cartes de prix à droite.
  const dropRatios =
    dir === 1
      ? [0.15 + jitter(0.015), 0.29 + jitter(0.015), 0.43 + jitter(0.015), 0.57 + jitter(0.012)]
      : [0.39 + jitter(0.015), 0.53 + jitter(0.015), 0.69 + jitter(0.015), 0.84 + jitter(0.012)];

  const drops: GiftDropSpec[] = [
    {
      id: 0,
      kind: classics[0],
      dropXRatio: dropRatios[0],
      dropAtSec: dir === 1 ? 1.35 : 2.75,
      santaArriveSec: dir === 1 ? 2.75 : 3.95,
      brakeDurSec: 0.18,
      pickupDurSec: 0.34,
      scale: 0.33
    },
    {
      id: 1,
      kind: classics[1],
      dropXRatio: dropRatios[1],
      dropAtSec: dir === 1 ? 2.45 : 3.85,
      santaArriveSec: dir === 1 ? 4.35 : 5.55,
      brakeDurSec: 0.18,
      pickupDurSec: 0.34,
      scale: 0.34
    },
    {
      id: 2,
      kind: classics[2],
      dropXRatio: dropRatios[2],
      dropAtSec: dir === 1 ? 3.55 : 4.95,
      santaArriveSec: dir === 1 ? 5.95 : 7.15,
      brakeDurSec: 0.18,
      pickupDurSec: 0.34,
      scale: 0.35
    },
    {
      id: 3,
      kind: heroGift,
      dropXRatio: dropRatios[3],
      dropAtSec: dir === 1 ? 4.65 : 6.05,
      santaArriveSec: dir === 1 ? 7.55 : 8.75,
      brakeDurSec: 0.2,
      pickupDurSec: 0.4,
      scale: heroGift === 'insertech-laptop' ? 0.39 : 0.4
    }
  ];

  return {
    dir,
    drops,
    totalDurationSec: TOTAL_CHASE_SEC,
    lastPickedCount: 0,
    bouncedFlags: [false, false, false, false, false, false, false, false],
    pickedFlags: [false, false, false, false],
    fistBangSpawned: false,
    stepTimerSanta: 0,
    stepTimerGrinch: 0,
    breathTimer: 0,
    sweatTimer: 0
  };
}

function getGroundY(viewportH: number): number {
  const ticker = document.querySelector('[data-public-ticker="true"]');
  if (ticker) {
    const rect = ticker.getBoundingClientRect();
    if (rect.top > viewportH * 0.5 && rect.top <= viewportH) {
      return Math.round(rect.top) + 2;
    }
  }
  return viewportH - 12;
}

function toScreenX(localX: number, dir: 1 | -1, viewportW: number): number {
  return dir === 1 ? localX : viewportW - localX;
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  rx: number,
  ry: number,
  isDark: boolean,
  alpha = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha * (isDark ? 0.42 : 0.22);
  ctx.fillStyle = isDark ? '#090412' : '#24374a';
  ctx.beginPath();
  ctx.ellipse(cx, groundY - 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDarkHalo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  isDark: boolean
): void {
  if (!isDark) return;
  ctx.save();
  const grad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
  grad.addColorStop(0, 'rgba(253, 224, 71, 0.22)');
  grad.addColorStop(0.6, 'rgba(186, 230, 253, 0.09)');
  grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPaintedLimb(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  pivotX: number,
  pivotY: number,
  angleRad: number,
  drawW: number,
  drawH: number,
  anchorXRatio: number,
  anchorYRatio: number,
  isBack: boolean
): void {
  ctx.save();
  if (isBack) {
    ctx.filter = 'brightness(0.8)';
  }
  ctx.translate(pivotX, pivotY);
  ctx.rotate(-angleRad);
  ctx.drawImage(img, -drawW * anchorXRatio, -drawH * anchorYRatio, drawW, drawH);
  ctx.restore();
}

/** Jambes et bottes peintes articulées à 60 FPS sous l'ourlet du Père Noël. */
function drawSantaLegs(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteBank,
  charH: number,
  legPhase: number,
  mode: LegMode
): void {
  const hipY = -charH * 0.295;
  const thighLen = charH * 0.145;
  const thighH = charH * 0.195;
  const thighW = (sprites.santaThigh.width / sprites.santaThigh.height) * thighH;
  const bootH = charH * 0.228;
  const bootW = (sprites.santaBoot.width / sprites.santaBoot.height) * bootH;
  const soleFromKnee = bootH * 0.78;

  const renderSingleLeg = (isFront: boolean) => {
    const ph = isFront ? legPhase : legPhase + Math.PI;
    let hipX = isFront ? charH * 0.03 : -charH * 0.045;
    let thighAngle = 0;
    let bootAngle = 0;

    if (mode === 'run') {
      const swing = Math.sin(ph);
      const lift = Math.max(0, Math.cos(ph));
      thighAngle = swing * 0.78 - 0.04;
      bootAngle = thighAngle - 0.24 - lift * 0.5;
    } else if (mode === 'brake') {
      hipX = isFront ? charH * 0.045 : -charH * 0.06;
      thighAngle = isFront ? 0.58 : -0.52;
      bootAngle = isFront ? 0.26 : -0.24;
    } else if (mode === 'pickup') {
      hipX = isFront ? charH * 0.055 : -charH * 0.07;
      thighAngle = isFront ? 0.44 : -0.46;
      bootAngle = isFront ? -0.08 : -0.22;
    } else {
      hipX = isFront ? charH * 0.055 : -charH * 0.075;
      thighAngle = isFront ? 0.34 : -0.4;
      bootAngle = isFront ? 0.04 : -0.1;
    }

    const rawKneeX = hipX + Math.sin(thighAngle) * thighLen;
    const rawKneeY = hipY + Math.cos(thighAngle) * thighLen;
    const maxKneeY = -soleFromKnee * Math.max(0.65, Math.cos(bootAngle));
    const kneeY = Math.min(maxKneeY, rawKneeY);
    const kneeX = rawKneeX;
    const actualThighAngle = Math.atan2(kneeX - hipX, kneeY - hipY);

    drawPaintedLimb(
      ctx,
      sprites.santaThigh,
      hipX,
      hipY,
      actualThighAngle,
      thighW,
      thighH,
      0.5,
      0.16,
      !isFront
    );
    drawPaintedLimb(
      ctx,
      sprites.santaBoot,
      kneeX,
      kneeY,
      bootAngle,
      bootW,
      bootH,
      0.36,
      0.18,
      !isFront
    );
  };

  renderSingleLeg(false);
  renderSingleLeg(true);
}

/** Jambes vertes poilues et bottes recourbées peintes articulées pour le lutin. */
function drawGrinchLegs(
  ctx: CanvasRenderingContext2D,
  sprites: SpriteBank,
  charH: number,
  legPhase: number
): void {
  const hipY = -charH * 0.295;
  const thighLen = charH * 0.14;
  const thighH = charH * 0.195;
  const thighW = (sprites.grinchThigh.width / sprites.grinchThigh.height) * thighH;
  const footH = charH * 0.228;
  const footW = (sprites.grinchFoot.width / sprites.grinchFoot.height) * footH;
  const soleFromKnee = footH * 0.78;

  const renderLeg = (isFront: boolean) => {
    const ph = isFront ? legPhase : legPhase + Math.PI;
    const swing = Math.sin(ph);
    const lift = Math.max(0, Math.cos(ph));
    const thighAngle = swing * 0.76 - 0.06;
    const footAngle = thighAngle - 0.28 - lift * 0.56;

    const hipX = isFront ? charH * 0.035 : -charH * 0.045;
    const rawKneeX = hipX + Math.sin(thighAngle) * thighLen;
    const rawKneeY = hipY + Math.cos(thighAngle) * thighLen;
    const maxKneeY = -soleFromKnee * Math.max(0.65, Math.cos(footAngle));
    const kneeY = Math.min(maxKneeY, rawKneeY);
    const kneeX = rawKneeX;
    const actualThighAngle = Math.atan2(kneeX - hipX, kneeY - hipY);

    drawPaintedLimb(
      ctx,
      sprites.grinchThigh,
      hipX,
      hipY,
      actualThighAngle,
      thighW,
      thighH,
      0.5,
      0.16,
      !isFront
    );
    drawPaintedLimb(
      ctx,
      sprites.grinchFoot,
      kneeX,
      kneeY,
      footAngle,
      footW,
      footH,
      0.35,
      0.18,
      !isFront
    );
  };

  renderLeg(false);
  renderLeg(true);
}

function drawBangMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  // Barre du « ! »
  ctx.beginPath();
  ctx.moveTo(-size * 0.16, -size * 0.62);
  ctx.lineTo(size * 0.2, -size * 0.62);
  ctx.lineTo(size * 0.08, -size * 0.12);
  ctx.lineTo(-size * 0.08, -size * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Point du « ! »
  ctx.beginPath();
  ctx.arc(0, size * 0.08, size * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSparkleStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a + Math.PI / 4) * (r * 0.34), Math.sin(a + Math.PI / 4) * (r * 0.34));
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function spawnSnowBurst(particles: Particle[], x: number, y: number, count: number, dirBias: number, sizeScale: number): void {
  for (let i = 0; i < count; i++) {
    particles.push({
      kind: 'snow',
      x: x + randRange(-8, 8),
      y: y - randRange(2, 10),
      vx: dirBias * randRange(25, 110) + randRange(-40, 40),
      vy: -randRange(35, 125),
      age: 0,
      maxAge: randRange(0.38, 0.72),
      size: randRange(2.4, 5.2) * sizeScale,
      rot: 0,
      vRot: 0
    });
  }
}

function spawnSparkleBurst(particles: Particle[], x: number, y: number, count: number, sizeScale: number): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + randRange(-0.25, 0.25);
    const speed = randRange(50, 145);
    particles.push({
      kind: 'sparkle',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      age: 0,
      maxAge: randRange(0.45, 0.8),
      size: randRange(4.5, 8.5) * sizeScale,
      rot: randRange(0, Math.PI),
      vRot: randRange(-4, 4)
    });
  }
}

/**
 * Calcule la position, l'échelle écrasée (squash-and-stretch) et l'angle d'un cadeau en vol ou au sol.
 * Renvoie null si le cadeau est encore dans le sac ou déjà ramassé.
 */
function computeGiftPose(
  spec: GiftDropSpec,
  tSec: number,
  cfg: ChaseRunConfig,
  viewportW: number,
  groundY: number,
  charH: number,
  grinchSpan: { startX: number; endX: number }
): { x: number; y: number; rot: number; scaleX: number; scaleY: number; groundShadowScale: number } | null {
  const pickupDoneSec = spec.santaArriveSec + spec.brakeDurSec + spec.pickupDurSec;
  if (tSec < spec.dropAtSec || tSec >= pickupDoneSec) return null;

  const gProg = spec.dropAtSec / GRINCH_EXIT_SEC;
  const grinchLocalX = lerp(grinchSpan.startX, grinchSpan.endX, gProg);
  const spawnLocalX = grinchLocalX - charH * 0.42;
  const spawnY = groundY - charH * 0.4;
  const restLocalX = spec.dropXRatio * viewportW;
  const elapsed = tSec - spec.dropAtSec;

  const flight1End = 0.42;
  const bounce1End = 0.68;
  const bounce2End = 0.86;

  let localX = restLocalX;
  let y = groundY;
  let rot = 0;
  let scaleX = 1;
  let scaleY = 1;

  if (elapsed < flight1End) {
    const u = elapsed / flight1End;
    localX = lerp(spawnLocalX, restLocalX, easeOutCubic(u));
    // Arc parabolique de sortie du sac vers le rebord enneigé
    const peakY = spawnY - charH * 0.14;
    const arc = (1 - u) * (1 - u) * spawnY + 2 * (1 - u) * u * peakY + u * u * groundY;
    y = arc;
    rot = -0.35 + u * 2.1;
  } else if (elapsed < bounce1End) {
    const u = (elapsed - flight1End) / (bounce1End - flight1End);
    y = groundY - Math.sin(u * Math.PI) * charH * 0.2;
    rot = u < 0.25 ? 0.15 : lerp(0.15, -0.08, (u - 0.25) / 0.75);
    if (u < 0.2) {
      scaleX = 1.24;
      scaleY = 0.78;
    }
  } else if (elapsed < bounce2End) {
    const u = (elapsed - bounce1End) / (bounce2End - bounce1End);
    y = groundY - Math.sin(u * Math.PI) * charH * 0.075;
    rot = lerp(-0.08, 0, u);
    if (u < 0.22) {
      scaleX = 1.12;
      scaleY = 0.89;
    }
  } else if (elapsed < bounce2End + 0.1) {
    scaleX = 1.06;
    scaleY = 0.94;
  }

  // Petit soulèvement vers les bras du Père Noël en fin de ramassage
  if (tSec >= spec.santaArriveSec + spec.brakeDurSec) {
    const pu = (tSec - (spec.santaArriveSec + spec.brakeDurSec)) / spec.pickupDurSec;
    if (pu > 0.35) {
      const liftU = (pu - 0.35) / 0.65;
      y = lerp(y, groundY - charH * 0.38, easeOutCubic(liftU));
      scaleX = lerp(scaleX, 0.84, liftU);
      scaleY = lerp(scaleY, 0.84, liftU);
    }
  }

  const distFromGround = Math.max(0, groundY - y);
  const groundShadowScale = clamp(1 - distFromGround / (charH * 0.55), 0.35, 1);

  return {
    x: toScreenX(localX, cfg.dir, viewportW),
    y,
    rot: rot * cfg.dir,
    scaleX,
    scaleY,
    groundShadowScale
  };
}

interface SantaTimelineState {
  localX: number;
  pose: SantaPose;
  legMode: LegMode;
  legPhase: number;
  bobY: number;
  pitchRad: number;
  fistShakePhase: number;
  carriedGifts: GiftDropSpec[];
  justPickedGiftId: number | null;
}

function evaluateSantaState(
  tSec: number,
  cfg: ChaseRunConfig,
  viewportW: number,
  charH: number,
  startX: number,
  endX: number
): SantaTimelineState | null {
  if (tSec < SANTA_ENTER_SEC || tSec > cfg.totalDurationSec) return null;

  const d0 = cfg.drops[0];
  const d1 = cfg.drops[1];
  const d2 = cfg.drops[2];
  const d3 = cfg.drops[3];

  const x0 = d0.dropXRatio * viewportW - charH * 0.14;
  const x1 = d1.dropXRatio * viewportW - charH * 0.14;
  const x2 = d2.dropXRatio * viewportW - charH * 0.14;
  const x3 = d3.dropXRatio * viewportW - charH * 0.14;

  const d0End = d0.santaArriveSec + d0.brakeDurSec + d0.pickupDurSec;
  const d1End = d1.santaArriveSec + d1.brakeDurSec + d1.pickupDurSec;
  const d2End = d2.santaArriveSec + d2.brakeDurSec + d2.pickupDurSec;
  const d3End = d3.santaArriveSec + d3.brakeDurSec + d3.pickupDurSec;
  const fistEnd = d3End + FIST_DURATION_SEC;

  let localX = x3;
  let pose: SantaPose = 'run';
  let legMode: LegMode = 'run';
  let pitchRad = 0.05;
  let bobY = 0;
  let fistShakePhase = 0;

  const carriedGifts: GiftDropSpec[] = [];
  if (tSec >= d0End) carriedGifts.push(d0);
  if (tSec >= d1End) carriedGifts.push(d1);
  if (tSec >= d2End) carriedGifts.push(d2);
  if (tSec >= d3End) carriedGifts.push(d3);

  const strideFactor = Math.PI / (charH * 0.44);
  let legPhase = 0;

  if (tSec < d0.santaArriveSec) {
    const u = (tSec - SANTA_ENTER_SEC) / (d0.santaArriveSec - SANTA_ENTER_SEC);
    localX = lerp(startX, x0, u);
  } else if (tSec < d0End) {
    localX = x0;
    const inStop = tSec - d0.santaArriveSec;
    if (inStop < d0.brakeDurSec) {
      pose = 'run';
      legMode = 'brake';
      pitchRad = -0.1;
    } else {
      pose = 'pickup';
      legMode = 'pickup';
      pitchRad = 0.08;
      bobY = charH * 0.04;
    }
  } else if (tSec < d1.santaArriveSec) {
    const u = (tSec - d0End) / (d1.santaArriveSec - d0End);
    localX = lerp(x0, x1, u);
  } else if (tSec < d1End) {
    localX = x1;
    const inStop = tSec - d1.santaArriveSec;
    if (inStop < d1.brakeDurSec) {
      pose = 'run';
      legMode = 'brake';
      pitchRad = -0.1;
    } else {
      pose = 'pickup';
      legMode = 'pickup';
      pitchRad = 0.08;
      bobY = charH * 0.04;
    }
  } else if (tSec < d2.santaArriveSec) {
    const u = (tSec - d1End) / (d2.santaArriveSec - d1End);
    localX = lerp(x1, x2, u);
  } else if (tSec < d2End) {
    localX = x2;
    const inStop = tSec - d2.santaArriveSec;
    if (inStop < d2.brakeDurSec) {
      pose = 'run';
      legMode = 'brake';
      pitchRad = -0.1;
    } else {
      pose = 'pickup';
      legMode = 'pickup';
      pitchRad = 0.08;
      bobY = charH * 0.04;
    }
  } else if (tSec < d3.santaArriveSec) {
    const u = (tSec - d2End) / (d3.santaArriveSec - d2End);
    localX = lerp(x2, x3, u);
  } else if (tSec < d3End) {
    localX = x3;
    const inStop = tSec - d3.santaArriveSec;
    if (inStop < d3.brakeDurSec) {
      pose = 'run';
      legMode = 'brake';
      pitchRad = -0.12;
    } else {
      pose = 'pickup';
      legMode = 'pickup';
      pitchRad = 0.1;
      bobY = charH * 0.045;
    }
  } else if (tSec < fistEnd) {
    localX = x3;
    pose = 'fist';
    legMode = 'fist';
    fistShakePhase = (tSec - d3End) * 14;
    pitchRad = -0.02 + Math.sin(fistShakePhase) * 0.045;
    bobY = Math.abs(Math.sin(fistShakePhase)) * -charH * 0.025;
  } else {
    const u = (tSec - fistEnd) / (cfg.totalDurationSec - fistEnd);
    localX = lerp(x3, endX, u * (0.7 + 0.3 * u));
  }

  legPhase = (localX - startX) * strideFactor;
  if (legMode === 'run') {
    bobY = -Math.abs(Math.sin(legPhase)) * charH * 0.048;
  }

  return {
    localX,
    pose,
    legMode,
    legPhase,
    bobY,
    pitchRad,
    fistShakePhase,
    carriedGifts,
    justPickedGiftId: null
  };
}

/**
 * Animation rare et cinématique 60 FPS en bas de l'Écran Public :
 * un lutin vert malicieux s'enfuit avec le gros sac rouge percé, sème 4 cadeaux
 * (dont un clin d'oeil Insertech), et le Père Noël le poursuit à pleines foulées
 * pour tout ramasser dans ses bras avant de lever le poing.
 */
export default function HolidayGrinchChase({ eventId }: HolidayGrinchChaseProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let disposed = false;
    let sprites: SpriteBank | null = null;
    let rafId: number | null = null;
    let nextTimerId: number | null = null;
    let retryTimerId: number | null = null;
    let activeRun: { cfg: ChaseRunConfig; tSec: number; particles: Particle[]; lastFrameMs: number } | null = null;

    const resizeCanvas = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const stepParticlesAndEvents = (
      run: { cfg: ChaseRunConfig; tSec: number; particles: Particle[] },
      dt: number,
      viewportW: number,
      groundY: number,
      charH: number,
      grinchSpan: { startX: number; endX: number },
      santaSpan: { startX: number; endX: number }
    ) => {
      const { cfg, tSec, particles } = run;

      // Événements de rebond des cadeaux (2 impacts) + ramassages
      cfg.drops.forEach((drop, idx) => {
        const elapsed = tSec - drop.dropAtSec;
        const dropScreenX = toScreenX(drop.dropXRatio * viewportW, cfg.dir, viewportW);
        if (elapsed >= 0.42 && !cfg.bouncedFlags[idx * 2]) {
          cfg.bouncedFlags[idx * 2] = true;
          spawnSnowBurst(particles, dropScreenX, groundY, 7, -cfg.dir * 0.4, charH / 140);
        }
        if (elapsed >= 0.68 && !cfg.bouncedFlags[idx * 2 + 1]) {
          cfg.bouncedFlags[idx * 2 + 1] = true;
          spawnSnowBurst(particles, dropScreenX, groundY, 4, -cfg.dir * 0.2, (charH / 140) * 0.75);
        }

        const pickupTime = drop.santaArriveSec + drop.brakeDurSec + drop.pickupDurSec;
        if (tSec >= drop.santaArriveSec && tSec < drop.santaArriveSec + dt * 2.2) {
          const brakeScreenX = toScreenX(drop.dropXRatio * viewportW - charH * 0.05, cfg.dir, viewportW);
          spawnSnowBurst(particles, brakeScreenX, groundY, 8, cfg.dir, charH / 140);
        }
        if (tSec >= pickupTime && !cfg.pickedFlags[idx]) {
          cfg.pickedFlags[idx] = true;
          const pScreenX = toScreenX(drop.dropXRatio * viewportW, cfg.dir, viewportW);
          spawnSparkleBurst(particles, pScreenX, groundY - charH * 0.25, idx === 3 ? 13 : 8, charH / 140);
        }
      });

      const d3 = cfg.drops[3];
      const fistStart = d3.santaArriveSec + d3.brakeDurSec + d3.pickupDurSec;
      if (tSec >= fistStart && !cfg.fistBangSpawned) {
        cfg.fistBangSpawned = true;
        const fx = toScreenX(d3.dropXRatio * viewportW - charH * 0.05, cfg.dir, viewportW);
        particles.push({
          kind: 'bang',
          x: fx + cfg.dir * charH * 0.26,
          y: groundY - charH * 1.06,
          vx: 0,
          vy: -18,
          age: 0,
          maxAge: 0.95,
          size: charH * 0.24,
          rot: 0,
          vRot: 0
        });
      }

      // Poudrerie sous les pas du Grinch
      if (tSec <= GRINCH_EXIT_SEC) {
        const gX = toScreenX(lerp(grinchSpan.startX, grinchSpan.endX, tSec / GRINCH_EXIT_SEC), cfg.dir, viewportW);
        cfg.stepTimerGrinch += dt;
        if (cfg.stepTimerGrinch >= 0.24) {
          cfg.stepTimerGrinch = 0;
          spawnSnowBurst(particles, gX - cfg.dir * charH * 0.05, groundY, 3, -cfg.dir, (charH / 140) * 0.65);
        }
        cfg.sweatTimer += dt;
        if (cfg.sweatTimer >= 0.42 && tSec > 1.8) {
          cfg.sweatTimer = 0;
          particles.push({
            kind: 'sweat',
            x: gX - cfg.dir * charH * 0.16,
            y: groundY - charH * 0.86,
            vx: -cfg.dir * randRange(24, 54),
            vy: -randRange(42, 72),
            age: 0,
            maxAge: 0.45,
            size: charH * 0.036,
            rot: 0,
            vRot: 0
          });
        }
      }

      // Poudrerie + vapeur d'hiver devant le Père Noël
      const santaState = evaluateSantaState(tSec, cfg, viewportW, charH, santaSpan.startX, santaSpan.endX);
      if (santaState) {
        const sX = toScreenX(santaState.localX, cfg.dir, viewportW);
        if (santaState.legMode === 'run') {
          cfg.stepTimerSanta += dt;
          if (cfg.stepTimerSanta >= 0.22) {
            cfg.stepTimerSanta = 0;
            spawnSnowBurst(particles, sX - cfg.dir * charH * 0.06, groundY, 4, -cfg.dir, (charH / 140) * 0.8);
          }
        }
        cfg.breathTimer += dt;
        if (cfg.breathTimer >= 0.36) {
          cfg.breathTimer = 0;
          particles.push({
            kind: 'breath',
            x: sX + cfg.dir * charH * 0.22,
            y: groundY - charH * 0.72,
            vx: cfg.dir * randRange(22, 46),
            vy: -randRange(14, 28),
            age: 0,
            maxAge: 0.55,
            size: charH * 0.055,
            rot: 0,
            vRot: 0
          });
        }
      }

      // Mise à jour physique des particules
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
        if (p.kind === 'snow' || p.kind === 'sweat') {
          p.vy += 320 * dt;
        } else if (p.kind === 'sparkle') {
          p.vy += 120 * dt;
        }
      }
    };

    const drawScene = (run: { cfg: ChaseRunConfig; tSec: number; particles: Particle[] }) => {
      if (!sprites) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const isDark = document.documentElement.classList.contains('dark');
      const groundY = getGroundY(h);
      const charH = clamp(Math.round(h * 0.135), 92, 185);
      const pad = charH * 1.15;
      const span = { startX: -pad, endX: w + pad };
      const { cfg, tSec, particles } = run;

      // 1. Cadeaux posés ou en vol (entre Grinch et Père Noël)
      for (const drop of cfg.drops) {
        const gPose = computeGiftPose(drop, tSec, cfg, w, groundY, charH, span);
        if (!gPose) continue;
        const gSprite = sprites.gifts[drop.kind];
        const gh = charH * drop.scale;
        const gw = (gSprite.width / gSprite.height) * gh;

        drawGroundShadow(ctx, gPose.x, groundY, gw * 0.55 * gPose.groundShadowScale, charH * 0.042 * gPose.groundShadowScale, isDark);
        ctx.save();
        ctx.translate(gPose.x, gPose.y);
        ctx.rotate(gPose.rot);
        ctx.scale(gPose.scaleX, gPose.scaleY);
        ctx.drawImage(gSprite, -gw / 2, -gh + 2, gw, gh);
        ctx.restore();
      }

      // 2. Lutin vert + gros sac rouge
      if (tSec >= GRINCH_ENTER_SEC && tSec <= GRINCH_EXIT_SEC) {
        const gProg = tSec / GRINCH_EXIT_SEC;
        const gLocalX = lerp(span.startX, span.endX, gProg);
        const gScreenX = toScreenX(gLocalX, cfg.dir, w);
        const legPhase = (gLocalX - span.startX) * (Math.PI / (charH * 0.48));
        const bobY = -Math.abs(Math.sin(legPhase)) * charH * 0.055;
        const lookingBack = (tSec >= 2.35 && tSec <= 3.45) || (tSec >= 5.15 && tSec <= 6.25);

        drawGroundShadow(ctx, gScreenX - cfg.dir * charH * 0.08, groundY, charH * 0.46, charH * 0.055, isDark);
        drawDarkHalo(ctx, gScreenX, groundY - charH * 0.55, charH * 0.72, isDark);

        ctx.save();
        ctx.translate(gScreenX, groundY);
        ctx.scale(cfg.dir, 1);

        // Jambes articulées peintes sous le buste
        drawGrinchLegs(ctx, sprites, charH, legPhase);

        // Gros sac rouge qui rebondit sur son dos (accroché tout contre son épaule)
        const sackSprite = sprites.sack;
        const sackH = charH * 0.72;
        const sackW = (sackSprite.width / sackSprite.height) * sackH;
        const sackBounceRot = -0.14 + Math.sin(legPhase) * 0.09;
        ctx.save();
        ctx.translate(-charH * 0.16, -charH * 0.54 + bobY * 1.15);
        ctx.rotate(sackBounceRot);
        ctx.drawImage(sackSprite, -sackW * 0.68, -sackH * 0.34, sackW, sackH);
        ctx.restore();

        // Buste et expression du lutin
        const grinchSprite = lookingBack ? sprites.grinchLookback : sprites.grinchForward;
        const torsoH = charH * 0.78;
        const torsoW = (grinchSprite.width / grinchSprite.height) * torsoH;
        ctx.save();
        ctx.translate(0, -charH * 0.22 + bobY);
        ctx.rotate(0.08 + Math.sin(legPhase) * 0.03);
        ctx.drawImage(grinchSprite, -torsoW * 0.5, -torsoH, torsoW, torsoH);
        // Sangle dorée discrète reliant le col du sac à son épaule
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(3.5, charH * 0.036);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-charH * 0.14, -torsoH * 0.44);
        ctx.quadraticCurveTo(-charH * 0.02, -torsoH * 0.26, charH * 0.05, -torsoH * 0.22);
        ctx.stroke();
        ctx.strokeStyle = '#d99b26';
        ctx.lineWidth = Math.max(2, charH * 0.02);
        ctx.stroke();
        ctx.restore();

        ctx.restore();
      }

      // 3. Père Noël avec jambes + bottes peintes articulées + pile de cadeaux grandissante
      const santaState = evaluateSantaState(tSec, cfg, w, charH, span.startX, span.endX);
      if (santaState) {
        const sScreenX = toScreenX(santaState.localX, cfg.dir, w);
        drawGroundShadow(ctx, sScreenX, groundY, charH * 0.44, charH * 0.055, isDark);
        drawDarkHalo(ctx, sScreenX, groundY - charH * 0.54, charH * 0.75, isDark);

        ctx.save();
        ctx.translate(sScreenX, groundY);
        ctx.scale(cfg.dir, 1);

        // Jambes + bottes noires peintes articulées SOUS l'ourlet de fourrure blanche
        drawSantaLegs(ctx, sprites, charH, santaState.legPhase, santaState.legMode);

        // Buste du Père Noël
        const santaSprite =
          santaState.pose === 'pickup'
            ? sprites.santaPickup
            : santaState.pose === 'fist'
              ? sprites.santaFist
              : sprites.santaRun;
        const torsoH = charH * 0.78;
        const torsoW = (santaSprite.width / santaSprite.height) * torsoH;
        ctx.save();
        ctx.translate(0, -charH * 0.22 + santaState.bobY);
        ctx.rotate(santaState.pitchRad);
        ctx.drawImage(santaSprite, -torsoW * 0.5, -torsoH, torsoW, torsoH);

        // Pile de cadeaux récupérés blottis contre le bras gauche (sans jamais cacher le visage ni le poing)
        if (santaState.carriedGifts.length > 0 && santaState.pose !== 'pickup') {
          const stackOffsets = [
            { dx: -torsoW * 0.06, dy: -torsoH * 0.2, rot: -0.12 },
            { dx: -torsoW * 0.18, dy: -torsoH * 0.26, rot: -0.2 },
            { dx: -torsoW * 0.09, dy: -torsoH * 0.36, rot: -0.08 },
            { dx: -torsoW * 0.16, dy: -torsoH * 0.48, rot: -0.16 }
          ];
          santaState.carriedGifts.forEach((gSpec, idx) => {
            const gSprite = sprites.gifts[gSpec.kind];
            const gh = charH * (gSpec.scale * 0.56);
            const gw = (gSprite.width / gSprite.height) * gh;
            const slot = stackOffsets[idx] || stackOffsets[stackOffsets.length - 1];
            const sway = Math.sin(santaState.legPhase + idx * 0.5) * 0.05;
            ctx.save();
            ctx.translate(slot.dx, slot.dy);
            ctx.rotate(slot.rot + sway);
            ctx.drawImage(gSprite, -gw / 2, -gh, gw, gh);
            ctx.restore();
          });
        }

        ctx.restore();
        ctx.restore();
      }

      // 4. Particules (poudrerie, étincelles dorées, vapeur hivernale, sueur, « ! »)
      for (const p of particles) {
        const life = 1 - p.age / p.maxAge;
        if (p.kind === 'snow') {
          ctx.save();
          ctx.globalAlpha = life * (isDark ? 0.9 : 0.85);
          ctx.fillStyle = isDark ? '#f1f5f9' : '#e6f0fa';
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(53, 100, 145, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          if (!isDark) ctx.stroke();
          ctx.restore();
        } else if (p.kind === 'sparkle') {
          drawSparkleStar(ctx, p.x, p.y, p.size * (0.6 + life * 0.5), p.rot, life);
        } else if (p.kind === 'breath') {
          ctx.save();
          ctx.globalAlpha = life * (isDark ? 0.34 : 0.42);
          ctx.fillStyle = isDark ? '#e2e8f0' : '#cbd5e1';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 + p.age * 0.8), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === 'sweat') {
          ctx.save();
          ctx.globalAlpha = life * 0.85;
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size * 0.7, p.size * 1.15, p.vx > 0 ? -0.4 : 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (p.kind === 'bang') {
          const popScale = p.age < 0.15 ? easeOutCubic(p.age / 0.15) : 1;
          drawBangMark(ctx, p.x, p.y, p.size * popScale, life);
        }
      }
    };

    const scheduleNextRun = (isFirst: boolean) => {
      if (disposed) return;
      if (nextTimerId !== null) window.clearTimeout(nextTimerId);
      const delayMs = isFirst
        ? randRange(FIRST_CHASE_MIN_MS, FIRST_CHASE_MAX_MS)
        : randRange(NEXT_CHASE_MIN_MS, NEXT_CHASE_MAX_MS);
      nextTimerId = window.setTimeout(() => {
        if (disposed) return;
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reducedMotion) {
          scheduleNextRun(false);
          return;
        }
        attemptStartRun(false);
      }, delayMs);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const startChase = (options?: {
      dir?: 1 | -1;
      heroGift?: 'insertech-laptop' | 'insertech-box';
      deterministic?: boolean;
      seekSec?: number;
    }) => {
      if (disposed || !sprites) return;
      stopLoop();
      if (retryTimerId !== null) {
        window.clearTimeout(retryTimerId);
        retryTimerId = null;
      }

      const cfg = createChaseConfig(options);
      const run = { cfg, tSec: 0, particles: [] as Particle[], lastFrameMs: performance.now() };
      activeRun = run;
      canvas.style.display = 'block';
      resizeCanvas();

      // En mode test déterministe (?testChase=1&testChaseSeek=X), rejouer la physique pas à pas jusqu'à X et figer l'image
      if (typeof options?.seekSec === 'number') {
        const target = clamp(options.seekSec, 0, cfg.totalDurationSec);
        const w = window.innerWidth;
        const h = window.innerHeight;
        const groundY = getGroundY(h);
        const charH = clamp(Math.round(h * 0.135), 92, 185);
        const pad = charH * 1.15;
        const span = { startX: -pad, endX: w + pad };
        const fixedDt = 1 / 60;
        while (run.tSec < target) {
          const step = Math.min(fixedDt, target - run.tSec);
          run.tSec += step;
          stepParticlesAndEvents(run, step, w, groundY, charH, span, span);
        }
        drawScene(run);
        return;
      }

      const tick = (nowMs: number) => {
        if (disposed || activeRun !== run) return;
        const dt = clamp((nowMs - run.lastFrameMs) / 1000, 0.001, 0.05);
        run.lastFrameMs = nowMs;
        run.tSec += dt;

        const w = window.innerWidth;
        const h = window.innerHeight;
        const groundY = getGroundY(h);
        const charH = clamp(Math.round(h * 0.135), 92, 185);
        const pad = charH * 1.15;
        const span = { startX: -pad, endX: w + pad };

        stepParticlesAndEvents(run, dt, w, groundY, charH, span, span);
        drawScene(run);

        if (run.tSec < run.cfg.totalDurationSec || run.particles.length > 0) {
          rafId = requestAnimationFrame(tick);
        } else {
          ctx.clearRect(0, 0, w, h);
          canvas.style.display = 'none';
          activeRun = null;
          rafId = null;
          scheduleNextRun(false);
        }
      };

      rafId = requestAnimationFrame(tick);
    };

    const attemptStartRun = (forceManual: boolean) => {
      if (disposed) return;
      if (!forceManual && readStoredRaffle(eventId).status !== 'idle') {
        // Un tirage au sort est en cours : reporter poliment jusqu'au retour au calme
        if (retryTimerId !== null) window.clearTimeout(retryTimerId);
        retryTimerId = window.setTimeout(() => attemptStartRun(false), 2000);
        return;
      }
      if (!forceManual && document.documentElement.dataset.publicVideoPlaying === 'true') {
        // Une vidéo est en cours de lecture : ne pas superposer de canvas plein écran pour préserver la fluidité
        if (retryTimerId !== null) window.clearTimeout(retryTimerId);
        retryTimerId = window.setTimeout(() => attemptStartRun(false), 3000);
        return;
      }
      startChase();
    };

    const unsubTrigger = subscribeHolidayChaseTrigger(eventId, () => {
      if (!sprites) return;
      attemptStartRun(true);
    });

    loadSpriteBank()
      .then((loaded) => {
        if (disposed) return;
        sprites = loaded;
        const params = new URLSearchParams(window.location.search);
        if (params.get('testChase') === '1') {
          const seekRaw = params.get('testChaseSeek');
          const seekSec = seekRaw !== null ? Number(seekRaw) : undefined;
          const dirParam = params.get('testChaseDir') === 'left' ? -1 : 1;
          const heroParam =
            params.get('testChaseHero') === 'box' ? 'insertech-box' : 'insertech-laptop';
          startChase({
            dir: dirParam,
            heroGift: heroParam,
            deterministic: true,
            seekSec: Number.isFinite(seekSec) ? seekSec : undefined
          });
        } else {
          scheduleNextRun(true);
        }
      })
      .catch(() => {
        // Silencieux si un sprite échoue à charger
      });

    return () => {
      disposed = true;
      stopLoop();
      if (nextTimerId !== null) window.clearTimeout(nextTimerId);
      if (retryTimerId !== null) window.clearTimeout(retryTimerId);
      unsubTrigger();
      window.removeEventListener('resize', resizeCanvas);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.style.display = 'none';
    };
  }, [eventId]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="holiday-grinch-chase-canvas"
      className="pointer-events-none fixed inset-0 z-30"
      style={{ display: 'none' }}
    />
  );
}
