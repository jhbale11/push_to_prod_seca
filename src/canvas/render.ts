import type { Claim } from "../../shared/types";

export const TRACK_ORDER = ["sales", "ml", "platform", "cs", "mktg", "exec"];

export interface Cam {
  ry: number;
  rx: number;
  dist: number;
  px: number;
  py: number;
}

export interface Projected {
  sx: number;
  sy: number;
  depth: number;
  persp: number;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** 3D → 2D 투영 (카메라 회전 + 원근) */
export function project(
  cam: Cam,
  W: number,
  H: number,
  x: number,
  y: number,
  z: number,
): Projected {
  const cy = Math.cos(cam.ry),
    sy = Math.sin(cam.ry);
  const x1 = x * cy - z * sy,
    z1 = x * sy + z * cy,
    y1 = y - 0.5;
  const cx = Math.cos(cam.rx),
    sx = Math.sin(cam.rx);
  const y2 = y1 * cx - z1 * sx,
    z2 = y1 * sx + z1 * cx,
    x2 = x1;
  const f = 2.8;
  const persp = f / (f + z2 * 0.55);
  const scale = Math.min(W, H) * 0.3 * cam.dist;
  return {
    sx: W / 2 + cam.px + x2 * scale * persp,
    sy: H / 2 + 24 + cam.py - y2 * scale * persp,
    depth: z2,
    persp,
  };
}

/** 진행단계 → HSL 색 (파랑222° → 보라270° → 주황30°) */
export function stageColor(s: number, l = 56): string {
  if (s == null || isNaN(s)) s = 0.5;
  s = clamp(s, 0, 1);
  let h: number, sat: number;
  if (s < 0.5) {
    h = 222 + (s / 0.5) * 48;
    sat = 50;
  } else {
    const t = (s - 0.5) / 0.5;
    h = (270 + t * 120) % 360;
    sat = 62;
  }
  return `hsl(${Math.round(h)},${sat}%,${l}%)`;
}

export interface CurvePt {
  x: number;
  y: number;
  z: number;
  imp: number;
  stage: number;
}

/** Catmull-Rom 보간 — x·y·z·imp·stage를 함께 보간(stage 누락 시 색 NaN 방지) */
export function catmull3(pts: CurvePt[], n: number): CurvePt[] {
  if (pts.length < 2) return pts.map((p) => ({ ...p }));
  const out: CurvePt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[i + 2] || pts[i + 1];
    for (let s = 0; s < n; s++) {
      const t = s / n,
        t2 = t * t,
        t3 = t2 * t;
      const fx = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push({
        x: fx(p0.x, p1.x, p2.x, p3.x),
        y: fx(p0.y, p1.y, p2.y, p3.y),
        z: fx(p0.z, p1.z, p2.z, p3.z),
        imp: p1.imp + (p2.imp - p1.imp) * t,
        stage: (p1.stage || 0.5) + ((p2.stage || 0.5) - (p1.stage || 0.5)) * t,
      });
    }
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}

export function trackZ(track: string): number {
  const i = TRACK_ORDER.indexOf(track);
  return (i / (TRACK_ORDER.length - 1) - 0.5) * 1.9;
}

const STAGE_KW: [string, number][] = [
  ["체결", 0.95],
  ["완료", 0.92],
  ["정산", 0.9],
  ["통과", 0.6],
  ["협상", 0.72],
  ["PoC", 0.5],
  ["제안", 0.5],
  ["검토", 0.4],
  ["면접", 0.5],
  ["작성", 0.45],
  ["이관", 0.4],
  ["수집", 0.4],
  ["준비", 0.35],
  ["합의", 0.55],
  ["견적", 0.3],
  ["접수", 0.15],
  ["공고", 0.1],
];

export function isStall(c: Claim): boolean {
  return c.attr === "블로커";
}

export function stageVal(c: Claim): number | null {
  const m = (c.val || "").match(/(\d+)%/);
  if (m) return clamp(+m[1] / 100, 0.05, 0.95);
  for (const [k, v] of STAGE_KW) {
    if ((c.val && c.val.includes(k)) || (c.attr && c.attr.includes(k))) return v;
  }
  return null;
}

export interface ProgPt {
  c: Claim;
  stage: number;
  stall: boolean;
}

export function workProgress(claims: Claim[]): ProgPt[] {
  const cs = claims.slice().sort((a, b) => a.createdAt - b.createdAt);
  let cur = 0.08;
  const prog: ProgPt[] = [];
  cs.forEach((c) => {
    const sv = stageVal(c);
    if (sv != null) cur = Math.max(cur, sv);
    else cur = Math.min(0.95, cur + 0.05);
    prog.push({ c, stage: cur, stall: isStall(c) });
  });
  return prog;
}

export interface ScreenPt {
  sx: number;
  sy: number;
  persp: number;
  depth: number;
  imp?: number;
  stage?: number;
}

// ───────── 시간 축 모델 ─────────
export type WorkStatus = "past" | "current" | "future";
export interface TimeSpan {
  start: number; // 첫 활동 시각
  end: number; // 완료 시각(과거) 또는 예상 완료(미래)
  progress: number;
  status: WorkStatus;
}

const DAY = 86400000;
const COMPLETE_RE = /(완료|체결|배포|정산|종료|클로즈|오픈)/;

/**
 * 업무의 시간 구간을 추정한다.
 * - 완료된 업무: start~마지막 클레임(과거)
 * - 진행/예정: start~예상완료(현재 이후로 뻗음). 진행률이 낮을수록 미래로 더 멀리.
 */
export function entityTimeSpan(claims: Claim[], now: number): TimeSpan {
  if (!claims.length)
    return { start: now, end: now, progress: 0.1, status: "current" };
  const sorted = claims.slice().sort((a, b) => a.createdAt - b.createdAt);
  const start = sorted[0].createdAt;
  const lastT = sorted[sorted.length - 1].createdAt;
  const prog = workProgress(claims).slice(-1)[0]?.stage ?? 0.1;
  const completed =
    prog >= 0.9 ||
    claims.some((c) => COMPLETE_RE.test(c.val) || /완료/.test(c.attr));
  const HORIZON = 3 * DAY;
  const end = completed
    ? lastT
    : Math.max(now + (1 - prog) * HORIZON, lastT + DAY * 0.2);
  const status: WorkStatus = completed
    ? "past"
    : (start + end) / 2 > now
      ? "future"
      : "current";
  return { start, end, progress: prog, status };
}

/** 튜브 외곽선 좌우 오프셋 */
export function roundedTube(
  sm: ScreenPt[],
  baseR: number,
): { L: { x: number; y: number }[]; R: { x: number; y: number }[] } {
  const L: { x: number; y: number }[] = [];
  const R: { x: number; y: number }[] = [];
  for (let i = 0; i < sm.length; i++) {
    const p = sm[i],
      pr = sm[i - 1] || sm[i],
      nx = sm[i + 1] || sm[i];
    let dx = nx.sx - pr.sx,
      dy = nx.sy - pr.sy,
      d = Math.hypot(dx, dy) || 1;
    const ox = -dy / d,
      oy = dx / d;
    const r = baseR * (0.35 + (p.imp ?? 0.5) * 1.3) * p.persp;
    L.push({ x: p.sx + ox * r, y: p.sy + oy * r });
    R.push({ x: p.sx - ox * r, y: p.sy - oy * r });
  }
  return { L, R };
}
