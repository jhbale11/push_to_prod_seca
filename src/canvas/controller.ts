import type { Claim, Entity } from "../../shared/types";
import {
  Cam,
  catmull3,
  CurvePt,
  entityTimeSpan,
  project as projectPure,
  roundedTube,
  ScreenPt,
  stageColor,
  TimeSpan,
  trackZ,
  TRACK_ORDER,
  workProgress,
} from "./render";
import { presetFor } from "./camera";
import {
  canSee,
  curClaims,
  SelCtx,
  trackColor,
  trackIcon,
  trackName,
  visibleEntityIds,
  workDisplay,
  workVisible,
  type Disp,
} from "../selectors";

export interface ControllerState {
  sel: SelCtx;
  view: "worm" | "front" | "top" | "graph";
  focusMode: "all" | "mine" | "focus";
  focusId: string | null;
  hoverId: string | null;
}

interface GNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const COLLAB_LABELS = ["요구", "경보", "반영", "영향", "차단", "지원", "연계", "유발", "관련"];

export class CanvasController {
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private getState: () => ControllerState;
  private onPick: (id: string) => void;
  private onHover: (id: string | null) => void;

  private DPR = Math.max(1, window.devicePixelRatio || 1);
  private W = 0;
  private H = 0;
  private raf = 0;

  private cam: Cam = { ry: 0.55, rx: 0.3, dist: 1, px: 0, py: 0 };
  private camT: Cam = { ry: 0.55, rx: 0.3, dist: 1, px: 0, py: 0 };

  private gnodes: Record<string, GNode> = {};
  private genergy = 1;
  private gPts: { x: number; y: number; r: number; id: string }[] = [];
  private gcam = { px: 0, py: 0, scale: 0.82 };
  private gdrag: any = null;
  private wormPts: { sx: number; sy: number; r: number; wid: string; depth: number }[] = [];
  private orbit: any = null;
  // 웜 뷰 시간축 범위 (drawWorm에서 매 프레임 갱신, drawAxes가 사용)
  private tMin = 0;
  private tMax = 0;
  private tNow = 0;

  constructor(
    cv: HTMLCanvasElement,
    getState: () => ControllerState,
    onPick: (id: string) => void,
    onHover: (id: string | null) => void,
  ) {
    this.cv = cv;
    this.ctx = cv.getContext("2d")!;
    this.getState = getState;
    this.onPick = onPick;
    this.onHover = onHover;
    this.bind();
  }

  // ───────── lifecycle ─────────
  start() {
    this.resize();
    this.initG();
    for (let i = 0; i < 80; i++) this.tickG();
    this.loop();
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.unbind();
  }

  resize() {
    const r = this.cv.parentElement!.getBoundingClientRect();
    this.W = r.width;
    this.H = r.height;
    this.cv.width = this.W * this.DPR;
    this.cv.height = this.H * this.DPR;
    this.cv.style.width = this.W + "px";
    this.cv.style.height = this.H + "px";
  }

  /** 뷰 전환 시 카메라 프리셋/그래프 에너지 적용 */
  applyView(view: string) {
    const p = presetFor(view);
    if (p) {
      this.camT.ry = p.ry;
      this.camT.rx = p.rx;
      this.camT.dist = 1;
      this.camT.px = 0;
      this.camT.py = 0;
    }
    if (view === "graph") this.genergy = 1;
  }

  bumpGraph() {
    this.genergy = 1;
  }

  // ───────── helpers ─────────
  private project(x: number, y: number, z: number) {
    return projectPure(this.cam, this.W, this.H, x, y, z);
  }
  private entitiesById(): Record<string, Entity> {
    return this.getState().sel.entitiesById;
  }

  // ───────── graph force ─────────
  private initG() {
    const ids = Object.keys(this.entitiesById());
    ids.forEach((id, i) => {
      if (!this.gnodes[id]) {
        const a = (i / ids.length) * 6.283;
        this.gnodes[id] = {
          x: Math.cos(a) * 260 + (((i * 53) % 40) - 20),
          y: Math.sin(a) * 210 + (((i * 31) % 40) - 20),
          vx: 0,
          vy: 0,
        };
      }
    });
  }
  private gVisibleIds(): string[] {
    const { sel } = this.getState();
    return visibleEntityIds(sel);
  }
  private gRadius(sel: SelCtx, id: string): number {
    const cs = curClaims(sel, id);
    const maxImp = Math.max(0.2, ...cs.map((c) => c.importance));
    return 8 + maxImp * 12;
  }

  private tickG() {
    const { sel } = this.getState();
    const ids = this.gVisibleIds();
    const set = new Set(ids);
    const rad: Record<string, number> = {};
    ids.forEach((id) => (rad[id] = this.gRadius(sel, id)));
    const rels = sel.relations.filter(
      (r) => r.label !== "담당" && set.has(r.fromId) && set.has(r.toId),
    );
    // 반발 (역제곱) — 더 강하게
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const a = this.gnodes[ids[i]],
          b = this.gnodes[ids[j]];
        if (!a || !b) continue;
        let dx = a.x - b.x,
          dy = a.y - b.y,
          d2 = dx * dx + dy * dy || 1,
          d = Math.sqrt(d2);
        const f = 5200 / d2,
          ux = dx / d,
          uy = dy / d;
        a.vx += ux * f;
        a.vy += uy * f;
        b.vx -= ux * f;
        b.vy -= uy * f;
      }
    // 스프링 (관계) — 휴식 거리 확대
    rels.forEach((r) => {
      const a = this.gnodes[r.fromId],
        b = this.gnodes[r.toId];
      if (!a || !b) return;
      let dx = b.x - a.x,
        dy = b.y - a.y,
        d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - 155) * 0.01,
        ux = dx / d,
        uy = dy / d;
      a.vx += ux * f;
      a.vy += uy * f;
      b.vx -= ux * f;
      b.vy -= uy * f;
    });
    // 적분 + 중심 복원
    ids.forEach((id) => {
      const n = this.gnodes[id];
      if (!n) return;
      n.vx += -n.x * 0.0012;
      n.vy += -n.y * 0.0012;
      n.vx *= 0.86;
      n.vy *= 0.86;
      n.x += n.vx;
      n.y += n.vy;
    });
    // 충돌 해소 — 반지름 기반 위치 보정으로 겹침 최소화
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const a = this.gnodes[ids[i]],
            b = this.gnodes[ids[j]];
          if (!a || !b) continue;
          let dx = a.x - b.x,
            dy = a.y - b.y,
            d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          const minD = rad[ids[i]] + rad[ids[j]] + 24;
          if (d < minD) {
            const push = (minD - d) / 2,
              ux = dx / d,
              uy = dy / d;
            const dragI = this.gdrag && this.gdrag.id === ids[i];
            const dragJ = this.gdrag && this.gdrag.id === ids[j];
            if (dragI) {
              b.x -= ux * push * 2;
              b.y -= uy * push * 2;
            } else if (dragJ) {
              a.x += ux * push * 2;
              a.y += uy * push * 2;
            } else {
              a.x += ux * push;
              a.y += uy * push;
              b.x -= ux * push;
              b.y -= uy * push;
            }
          }
        }
    }
  }

  // ───────── loop ─────────
  private loop = () => {
    const { view } = this.getState();
    this.cam.ry += (this.camT.ry - this.cam.ry) * 0.12;
    this.cam.rx += (this.camT.rx - this.cam.rx) * 0.12;
    this.cam.dist += (this.camT.dist - this.cam.dist) * 0.12;
    this.cam.px += (this.camT.px - this.cam.px) * 0.12;
    this.cam.py += (this.camT.py - this.cam.py) * 0.12;
    const ctx = this.ctx;
    ctx.setTransform(this.DPR, 0, 0, this.DPR, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    if (view === "graph") {
      if (this.genergy > 0.02 || this.gdrag) {
        this.tickG();
        this.genergy *= 0.99;
      }
      this.drawGraph();
    } else {
      this.drawWorm();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  // ───────── axes ─────────
  private drawAxes() {
    const ctx = this.ctx;
    const { sel } = this.getState();
    const tracksUsed = TRACK_ORDER.filter((t) =>
      Object.values(sel.entitiesById).some(
        (e) => e.track === t && workVisible(sel, e.id),
      ),
    );
    tracksUsed.forEach((t) => {
      const z = trackZ(t);
      const a = this.project(-1, 0, z),
        b = this.project(1, 0, z);
      ctx.strokeStyle = trackColor(sel, t);
      ctx.globalAlpha = 0.1;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
      const lab = this.project(-1.06, 0, z);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = trackColor(sel, t);
      ctx.font = "600 10px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(trackIcon(sel, t) + " " + trackName(sel, t), lab.sx, lab.sy + 4);
    });
    ctx.globalAlpha = 1;
    // ── 시간축 (과거 → 지금 → 미래) ──
    const tMin = this.tMin,
      tMax = this.tMax,
      tNow = this.tNow;
    if (tMax > tMin) {
      const timeToX = (t: number) => ((t - tMin) / (tMax - tMin)) * 2 - 1;
      const span = tMax - tMin,
        DAY = 86400000;
      let step = DAY;
      while (span / step > 7) step *= 2;
      const startTick = Math.ceil(tMin / step) * step;
      for (let t = startTick; t <= tMax; t += step) {
        const x = timeToX(t);
        const a = this.project(x, 0, -1.05),
          b = this.project(x, 1.0, -1.05);
        ctx.strokeStyle = "rgba(0,0,0,.04)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
        const d = new Date(t);
        const ll = this.project(x, -0.06, -1.05);
        ctx.fillStyle = "#cfcdc6";
        ctx.font = "8px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(d.getMonth() + 1 + "/" + d.getDate(), ll.sx, ll.sy);
      }
      // NOW 기준선
      const nx = timeToX(tNow);
      const na = this.project(nx, 0, -1.05),
        nb = this.project(nx, 1.06, -1.05);
      ctx.strokeStyle = "rgba(106,92,240,.55)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(na.sx, na.sy);
      ctx.lineTo(nb.sx, nb.sy);
      ctx.stroke();
      ctx.setLineDash([]);
      const nl = this.project(nx, -0.14, -1.05);
      ctx.fillStyle = "#6a5cf0";
      ctx.font = "600 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("지금", nl.sx, nl.sy);
      // 과거 / 미래 라벨
      ctx.fillStyle = "#b8b6ad";
      ctx.font = "9px sans-serif";
      const pl = this.project(-1, 1.12, -1.05);
      ctx.textAlign = "left";
      ctx.fillText("◀ 과거·완료", pl.sx, pl.sy);
      const fl = this.project(1, 1.12, -1.05);
      ctx.textAlign = "right";
      ctx.fillText("예정·미래 ▶", fl.sx, fl.sy);
    }
    const arr = this.project(0, -0.2, -1.05);
    ctx.fillStyle = "#b8b6ad";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("시간 →", arr.sx, arr.sy);
    const o = this.project(-1.05, 0, -1.05),
      tp = this.project(-1.05, 1, -1.05);
    ctx.strokeStyle = "rgba(0,0,0,.1)";
    ctx.beginPath();
    ctx.moveTo(o.sx, o.sy);
    ctx.lineTo(tp.sx, tp.sy);
    ctx.stroke();
    const il = this.project(-1.16, 0.5, -1.05);
    ctx.save();
    ctx.translate(il.sx, il.sy);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#b8b6ad";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("중요도 →", 0, 0);
    ctx.restore();
  }

  // 같은 트랙 안의 웜들을 깊이(Z)로 분산해 겹침을 줄인다
  private computeWormZ(sel: SelCtx, ids: string[]): Record<string, number> {
    const byTrack: Record<string, string[]> = {};
    ids.forEach((id) => {
      const t = sel.entitiesById[id].track;
      (byTrack[t] ??= []).push(id);
    });
    const z: Record<string, number> = {};
    Object.entries(byTrack).forEach(([t, list]) => {
      list.sort(); // 안정적 순서
      const base = trackZ(t);
      const n = list.length;
      const band = Math.min(0.26, 0.06 * (n - 1)); // 레인 폭(±0.13) 안에서 분산
      list.forEach((id, i) => {
        z[id] = n === 1 ? base : base + (i / (n - 1) - 0.5) * band;
      });
    });
    return z;
  }

  // ───────── worm ─────────
  private drawWorm() {
    const ctx = this.ctx;
    const { sel, focusMode, focusId, hoverId } = this.getState();
    this.wormPts = [];
    const zoomGlobal = this.cam.dist;
    const vis = visibleEntityIds(sel);
    if (!vis.length) {
      ctx.fillStyle = "#b8b6ad";
      ctx.font = "13px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("표시할 업무가 없습니다", this.W / 2, this.H / 2);
      return;
    }
    // ── 시간축 범위 계산 (모든 보이는 업무 기준) ──
    const now = Date.now();
    const spans: Record<string, TimeSpan> = {};
    let tMin = Infinity,
      tMax = -Infinity;
    vis.forEach((wid) => {
      const cs = sel.claims.filter((c) => c.entityId === wid && canSee(sel, c));
      if (!cs.length) return;
      const sp = entityTimeSpan(cs, now);
      spans[wid] = sp;
      cs.forEach((c) => {
        if (c.createdAt < tMin) tMin = c.createdAt;
        if (c.createdAt > tMax) tMax = c.createdAt;
      });
      if (sp.start < tMin) tMin = sp.start;
      if (sp.end > tMax) tMax = sp.end;
    });
    if (!isFinite(tMin)) {
      tMin = now - 86400000;
      tMax = now + 86400000;
    }
    tMin = Math.min(tMin, now);
    tMax = Math.max(tMax, now);
    const pad = ((tMax - tMin) || 86400000) * 0.06;
    tMin -= pad;
    tMax += pad;
    this.tMin = tMin;
    this.tMax = tMax;
    this.tNow = now;
    const timeToX = (t: number) => ((t - tMin) / (tMax - tMin)) * 2 - 1;

    this.drawAxes();
    const zMap = this.computeWormZ(sel, vis);
    const wormByEid: Record<string, { head: any; tail: any }> = {};
    const worms: any[] = [];
    vis.forEach((wid) => {
      const w = sel.entitiesById[wid];
      const cs = sel.claims.filter((c) => c.entityId === wid && canSee(sel, c));
      if (!cs.length) return;
      const prog = workProgress(cs);
      const z = zMap[wid] ?? trackZ(w.track);
      const sp = spans[wid];
      const w3: CurvePt[] = prog.map((p) => ({
        x: timeToX(p.c.createdAt),
        y: p.stall ? Math.max(0.04, p.c.importance - 0.12) : p.c.importance,
        z,
        imp: p.c.importance,
        stage: p.stage,
      }));
      const w3meta: any[] = prog.map((p) => ({
        stall: p.stall,
        c: p.c,
        stage: p.stage,
        projected: false,
      }));
      // 미래로 뻗는 머리: 진행/예정 업무는 예상 완료 시점까지 목을 늘인다
      const lastP = prog[prog.length - 1];
      if (sp && sp.end > lastP.c.createdAt + 60000) {
        w3.push({
          x: timeToX(sp.end),
          y: lastP.c.importance,
          z,
          imp: lastP.c.importance,
          stage: sp.progress,
        });
        w3meta.push({ stall: false, c: lastP.c, stage: sp.progress, projected: true });
      }
      const sm3 = catmull3(w3, 16);
      const sm: ScreenPt[] = sm3.map((p) => {
        const pr = this.project(p.x, p.y, p.z);
        return {
          sx: pr.sx,
          sy: pr.sy,
          persp: pr.persp,
          depth: pr.depth,
          imp: p.imp,
          stage: p.stage,
        };
      });
      const joints = w3.map((p, i) => {
        const pr = this.project(p.x, p.y, p.z);
        return {
          sx: pr.sx,
          sy: pr.sy,
          persp: pr.persp,
          depth: pr.depth,
          stage: w3meta[i].stage,
          stall: w3meta[i].stall,
          c: w3meta[i].c,
          projected: w3meta[i].projected,
        };
      });
      const avgDepth = sm.reduce((a, p) => a + p.depth, 0) / sm.length;
      wormByEid[wid] = {
        head: joints[joints.length - 1],
        tail: joints[0],
      };
      worms.push({
        wid,
        w,
        sm,
        joints,
        avgDepth,
        sp,
        disp: workDisplay(sel, focusMode, wid),
      });
    });

    // 협업 커넥터
    const collabRels = sel.relations.filter(
      (r) =>
        COLLAB_LABELS.includes(r.label) &&
        wormByEid[r.fromId] &&
        wormByEid[r.toId] &&
        sel.entitiesById[r.fromId].track !== sel.entitiesById[r.toId].track,
    );
    const anchor = focusId || hoverId;
    const chain = new Set<string>();
    if (anchor) {
      chain.add(anchor);
      for (let hop = 0; hop < 2; hop++) {
        const cur = [...chain];
        collabRels.forEach((r) => {
          if (cur.includes(r.fromId)) chain.add(r.toId);
          if (cur.includes(r.toId)) chain.add(r.fromId);
        });
      }
    }
    collabRels.forEach((r) => {
      const A = wormByEid[r.fromId],
        B = wormByEid[r.toId];
      const wa = sel.entitiesById[r.fromId],
        wb = sel.entitiesById[r.toId];
      const dispA = workDisplay(sel, focusMode, r.fromId),
        dispB = workDisplay(sel, focusMode, r.toId);
      if (dispA === "dim" && dispB === "dim" && !anchor) return;
      const onChain = chain.has(r.fromId) && chain.has(r.toId);
      const direct = anchor === r.fromId || anchor === r.toId;
      const p1 = A.head,
        p2 = B.tail;
      const mx = (p1.sx + p2.sx) / 2,
        my = (p1.sy + p2.sy) / 2 - Math.abs(p2.sx - p1.sx) * 0.16 - 24;
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.quadraticCurveTo(mx, my, p2.sx, p2.sy);
      const grad = ctx.createLinearGradient(p1.sx, p1.sy, p2.sx, p2.sy);
      grad.addColorStop(0, trackColor(sel, wa.track));
      grad.addColorStop(1, trackColor(sel, wb.track));
      ctx.strokeStyle = grad;
      ctx.globalAlpha = anchor ? (direct ? 0.85 : onChain ? 0.4 : 0.04) : 0.1;
      ctx.lineWidth = direct ? 2.4 : onChain ? 1.6 : 1;
      ctx.setLineDash(direct ? [] : [5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (direct || (onChain && zoomGlobal > 1.1)) {
        ctx.fillStyle = "#5a5950";
        ctx.font = "600 9px sans-serif";
        ctx.textAlign = "center";
        ctx.globalAlpha = 0.92;
        ctx.fillText(r.label, mx, my + 3);
        const ang = Math.atan2(p2.sy - my, p2.sx - mx);
        ctx.beginPath();
        ctx.moveTo(p2.sx, p2.sy);
        ctx.lineTo(p2.sx - 8 * Math.cos(ang - 0.4), p2.sy - 8 * Math.sin(ang - 0.4));
        ctx.moveTo(p2.sx, p2.sy);
        ctx.lineTo(p2.sx - 8 * Math.cos(ang + 0.4), p2.sy - 8 * Math.sin(ang + 0.4));
        ctx.strokeStyle = trackColor(sel, wb.track);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);

    worms.sort((a, b) => a.avgDepth - b.avgDepth);
    const zoom = this.cam.dist;
    // 라벨은 본체를 모두 그린 뒤 겹침 회피로 한 번에 배치한다
    const headLabels: any[] = [];
    const jointLabels: any[] = [];
    worms.forEach((wm) => {
      const { wid, w, sm, joints, disp, sp } = wm as {
        wid: string;
        w: Entity;
        sm: ScreenPt[];
        joints: any[];
        disp: Disp;
        sp: TimeSpan;
      };
      const isFocus = wid === focusId,
        isHover = wid === hoverId;
      const emph = isFocus || isHover;
      // dim도 약간 보이게 해서 회사 전체 진행을 한눈에 (mine은 선명, 나머지는 은은)
      const baseA = disp === "full" ? 1 : disp === "rel" ? 0.55 : 0.2;
      const gray = disp === "dim";
      const headStage = joints[joints.length - 1].stage;
      if (sm.length > 1) {
        const g = roundedTube(sm, 12);
        ctx.beginPath();
        ctx.moveTo(g.L[0].x, g.L[0].y);
        for (let i = 1; i < g.L.length; i++) ctx.lineTo(g.L[i].x, g.L[i].y);
        for (let i = g.R.length - 1; i >= 0; i--) ctx.lineTo(g.R[i].x, g.R[i].y);
        ctx.closePath();
        ctx.fillStyle = gray ? "#d8d6cf" : stageColor(headStage, 72);
        ctx.globalAlpha = (emph ? 0.3 : 0.12) * baseA + (gray ? 0.03 : 0);
        ctx.fill();
        const g2 = roundedTube(sm, 5.5);
        for (let i = 0; i < sm.length - 1; i++) {
          ctx.beginPath();
          ctx.moveTo(g2.L[i].x, g2.L[i].y);
          ctx.lineTo(g2.L[i + 1].x, g2.L[i + 1].y);
          ctx.lineTo(g2.R[i + 1].x, g2.R[i + 1].y);
          ctx.lineTo(g2.R[i].x, g2.R[i].y);
          ctx.closePath();
          if (gray) {
            ctx.fillStyle = "#c4c2ba";
          } else {
            const sg = ctx.createLinearGradient(
              sm[i].sx,
              sm[i].sy,
              sm[i + 1].sx,
              sm[i + 1].sy,
            );
            sg.addColorStop(0, stageColor(sm[i].stage!, 58));
            sg.addColorStop(1, stageColor(sm[i + 1].stage!, 58));
            ctx.fillStyle = sg;
          }
          ctx.globalAlpha = (emph ? 0.92 : 0.62) * baseA;
          ctx.fill();
        }
        if (!gray) {
          const a = sm[sm.length - 2],
            b = sm[sm.length - 1];
          const ang = Math.atan2(b.sy - a.sy, b.sx - a.sx);
          const hw = (5 + headStage * 5) * b.persp;
          ctx.save();
          ctx.translate(b.sx, b.sy);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(hw * 1.4, 0);
          ctx.lineTo(-hw * 0.5, hw);
          ctx.lineTo(-hw * 0.5, -hw);
          ctx.closePath();
          ctx.fillStyle = stageColor(headStage, 52);
          ctx.globalAlpha = (emph ? 0.95 : 0.6) * baseA;
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      joints.forEach((p: any) => {
        const r = (3 + p.c.importance * 9) * p.persp;
        if (p.projected) {
          // 미래 머리: 마커 원 생략(화살촉은 본체로 그려짐), 클릭 영역만 등록
          this.wormPts.push({ sx: p.sx, sy: p.sy, r: r + 4, wid, depth: p.depth });
          return;
        }
        const sc = gray ? "#b0aea6" : stageColor(p.stage, 56);
        if (p.stall) {
          ctx.save();
          ctx.translate(p.sx, p.sy);
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
          ctx.fillStyle = gray ? "#eee" : "#fff3e6";
          ctx.globalAlpha = baseA;
          ctx.fill();
          ctx.strokeStyle = gray ? "#b0aea6" : "#d9700b";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        } else {
          const rg = ctx.createRadialGradient(
            p.sx - r * 0.35,
            p.sy - r * 0.35,
            r * 0.1,
            p.sx,
            p.sy,
            r,
          );
          rg.addColorStop(0, gray ? "#eee" : "#fff");
          rg.addColorStop(0.45, gray ? "#cfcdc6" : stageColor(p.stage, 72));
          rg.addColorStop(1, sc);
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, r, 0, 6.283);
          ctx.globalAlpha = emph ? 1 : baseA;
          ctx.fillStyle = rg;
          ctx.fill();
          ctx.lineWidth = isFocus ? 2 : 1;
          ctx.strokeStyle = sc;
          if (p.c.status === "pending") ctx.setLineDash([3, 2]);
          else ctx.setLineDash([]);
          ctx.stroke();
          ctx.setLineDash([]);
          if (p.c.trust === "conflict") {
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r - 2.5, 0, 6.283);
            ctx.strokeStyle = "#d9700b";
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }
        if ((zoom > 1.3 || emph) && !gray) {
          jointLabels.push({
            sx: p.sx,
            sy: p.sy - r - 4,
            text: p.c.attr + " " + p.c.val,
            emph,
          });
        }
        this.wormPts.push({ sx: p.sx, sy: p.sy, r: r + 4, wid, depth: p.depth });
      });
      const head = joints[joints.length - 1];
      const hr = (3 + head.c.importance * 9) * head.persp;
      // 라벨 후보로 수집 (배치는 아래에서 겹침 회피)
      if (emph || !gray || zoom > 1.4) {
        const showSub = !gray && (emph || zoom > 1.2);
        const statusLab =
          sp?.status === "past"
            ? "완료"
            : sp?.status === "future"
              ? "예정 " + Math.round(headStage * 100) + "%"
              : "진행 중 " + Math.round(headStage * 100) + "%";
        headLabels.push({
          x: head.sx + hr + 6,
          y: head.sy + 3,
          name: w.name,
          sub: showSub ? statusLab : null,
          nameColor: gray ? "#a3a199" : emph ? stageColor(headStage, 40) : "#3a392f",
          subColor: sp?.status === "future" ? "#2563a8" : "#9a988e",
          emph,
          gray,
          imp: head.c.importance,
          disp,
        });
      }
      ctx.globalAlpha = 1;
    });

    this.drawLabels(headLabels, jointLabels);
  }

  // 라벨 겹침 회피: 우선순위 순으로 사각형을 배치하고, 겹치면 위/아래로 살짝 밀거나 생략한다
  private drawLabels(headLabels: any[], jointLabels: any[]) {
    const ctx = this.ctx;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const overlaps = (r: { x: number; y: number; w: number; h: number }) =>
      placed.some(
        (p) =>
          !(r.x + r.w < p.x || r.x > p.x + p.w || r.y + r.h < p.y || r.y > p.y + p.h),
      );
    // baseY = 텍스트 baseline. rect top ≈ baseY-9
    const place = (x: number, baseY: number, w: number, h: number, force: boolean) => {
      const tries = [0, -13, 13, -26, 26, -39, 39, -52, 52];
      for (const dy of tries) {
        const rect = { x, y: baseY + dy - 9, w, h };
        if (force || !overlaps(rect)) {
          placed.push(rect);
          return baseY + dy;
        }
      }
      return force ? baseY : null;
    };
    const halo = (text: string, x: number, y: number, color: string) => {
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(250,250,248,.9)";
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };

    const rank = (d: string) => (d === "full" ? 0 : d === "rel" ? 1 : 2);
    headLabels.sort(
      (a, b) =>
        Number(b.emph) - Number(a.emph) || rank(a.disp) - rank(b.disp) || b.imp - a.imp,
    );

    ctx.textAlign = "left";
    for (const L of headLabels) {
      ctx.font = (L.emph ? "600 " : "") + "11px sans-serif";
      const w = ctx.measureText(L.name).width;
      const h = L.sub ? 23 : 14;
      const y = place(L.x, L.y, w, h, L.emph);
      if (y == null) continue;
      ctx.globalAlpha = L.gray ? 0.5 : 1;
      halo(L.name, L.x, y, L.nameColor);
      if (L.sub) {
        ctx.font = "9px sans-serif";
        halo(L.sub, L.x, y + 12, L.subColor);
      }
      ctx.globalAlpha = 1;
    }

    jointLabels.sort((a, b) => Number(b.emph) - Number(a.emph));
    ctx.textAlign = "center";
    ctx.font = "9px sans-serif";
    for (const L of jointLabels) {
      const w = ctx.measureText(L.text).width;
      const y = place(L.sx - w / 2, L.sy, w, 11, L.emph);
      if (y == null) continue;
      ctx.globalAlpha = 0.95;
      halo(L.text, L.sx, y, "#5a5950");
      ctx.globalAlpha = 1;
    }
  }

  // ───────── graph ─────────
  private drawGraph() {
    const ctx = this.ctx;
    const { sel, focusMode, focusId, hoverId } = this.getState();
    ctx.save();
    ctx.translate(this.W / 2 + this.gcam.px, this.H / 2 + this.gcam.py);
    ctx.scale(this.gcam.scale, this.gcam.scale);
    const ids = this.gVisibleIds();
    const set = new Set(ids);
    this.gPts = [];
    const anchor = focusId || hoverId;
    const chain = new Set<string>();
    if (anchor) {
      chain.add(anchor);
      const cr = sel.relations.filter(
        (r) => set.has(r.fromId) && set.has(r.toId) && r.label !== "담당",
      );
      for (let h = 0; h < 2; h++) {
        const c = [...chain];
        cr.forEach((r) => {
          if (c.includes(r.fromId)) chain.add(r.toId);
          if (c.includes(r.toId)) chain.add(r.fromId);
        });
      }
    }
    sel.relations
      .filter((r) => r.label !== "담당" && set.has(r.fromId) && set.has(r.toId))
      .forEach((r) => {
        const a = this.gnodes[r.fromId],
          b = this.gnodes[r.toId];
        if (!a || !b) return;
        const wa = sel.entitiesById[r.fromId],
          wb = sel.entitiesById[r.toId];
        const cross = wa.track !== wb.track;
        const onChain = anchor && chain.has(r.fromId) && chain.has(r.toId);
        const direct = anchor && (anchor === r.fromId || anchor === r.toId);
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        grad.addColorStop(0, trackColor(sel, wa.track));
        grad.addColorStop(1, trackColor(sel, wb.track));
        ctx.strokeStyle = cross ? grad : "#c9c7bf";
        ctx.globalAlpha = anchor
          ? direct
            ? 0.85
            : onChain
              ? 0.4
              : 0.05
          : cross
            ? 0.32
            : 0.18;
        ctx.lineWidth = direct ? 2.4 : onChain ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        if (direct || (onChain && this.gcam.scale > 1.05)) {
          const mx = (a.x + b.x) / 2,
            my = (a.y + b.y) / 2;
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = "#5a5950";
          ctx.font = "600 9px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(r.label, mx, my - 3);
          const ang = Math.atan2(b.y - a.y, b.x - a.x),
            hx = b.x - Math.cos(ang) * 11,
            hy = b.y - Math.sin(ang) * 11;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(hx - 8 * Math.cos(ang - 0.4), hy - 8 * Math.sin(ang - 0.4));
          ctx.moveTo(hx, hy);
          ctx.lineTo(hx - 8 * Math.cos(ang + 0.4), hy - 8 * Math.sin(ang + 0.4));
          ctx.strokeStyle = trackColor(sel, wb.track);
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      });
    ctx.globalAlpha = 1;
    ids.forEach((id) => {
      const w = sel.entitiesById[id],
        n = this.gnodes[id];
      if (!n) return;
      const cs = curClaims(sel, id);
      const prog = workProgress(cs);
      const stage = prog.length ? prog[prog.length - 1].stage : 0.3;
      const maxImp = Math.max(0.2, ...cs.map((c) => c.importance));
      const r = 8 + maxImp * 12;
      const disp = workDisplay(sel, focusMode, id);
      const gray = disp === "dim";
      const dimmed = anchor && !chain.has(id);
      const pend = cs.some((c) => c.status === "pending");
      const conflict = cs.some((c) => c.trust === "conflict");
      const blocked = cs.some((c) => c.attr === "블로커");
      ctx.globalAlpha = gray ? 0.25 : dimmed ? 0.2 : 1;
      ctx.beginPath();
      ctx.arc(n.x, n.y, r + 3.5, -Math.PI / 2, -Math.PI / 2 + stage * 6.283);
      ctx.strokeStyle = gray ? "#c4c2ba" : stageColor(stage, 52);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      const rg = ctx.createRadialGradient(
        n.x - r * 0.3,
        n.y - r * 0.3,
        r * 0.1,
        n.x,
        n.y,
        r,
      );
      rg.addColorStop(0, "#fff");
      rg.addColorStop(0.5, gray ? "#e8e6df" : trackColor(sel, w.track) + "33");
      rg.addColorStop(1, gray ? "#cfcdc6" : trackColor(sel, w.track));
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, 6.283);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.lineWidth = id === focusId ? 2.5 : id === hoverId ? 2 : 1.2;
      ctx.strokeStyle = gray ? "#b0aea6" : trackColor(sel, w.track);
      if (pend) ctx.setLineDash([4, 3]);
      else ctx.setLineDash([]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (blocked) {
        ctx.beginPath();
        ctx.arc(n.x + r * 0.7, n.y - r * 0.7, 3.5, 0, 6.283);
        ctx.fillStyle = "#d9700b";
        ctx.fill();
      }
      if (conflict) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r - 3, 0, 6.283);
        ctx.strokeStyle = "#d9700b";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      // 선택 노드 강조 헤일로
      if (id === focusId) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 7, 0, 6.283);
        ctx.strokeStyle = trackColor(sel, w.track);
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.globalAlpha = gray ? 0.4 : dimmed ? 0.3 : 1;
      ctx.fillStyle = "#3a392f";
      ctx.font = (id === focusId ? "600 " : "") + "10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(w.name, n.x, n.y + r + 12);
      this.gPts.push({
        x: n.x * this.gcam.scale + this.W / 2 + this.gcam.px,
        y: n.y * this.gcam.scale + this.H / 2 + this.gcam.py,
        r: (r + 5) * this.gcam.scale,
        id,
      });
    });
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ───────── interaction ─────────
  private onDown = (e: MouseEvent) => {
    const rt = this.cv.getBoundingClientRect();
    const mx = e.clientX - rt.left,
      my = e.clientY - rt.top;
    const { view } = this.getState();
    if (view === "graph") {
      let hit: any = null;
      for (let i = this.gPts.length - 1; i >= 0; i--) {
        const p = this.gPts[i];
        if ((mx - p.x) ** 2 + (my - p.y) ** 2 <= p.r * p.r) {
          hit = p;
          break;
        }
      }
      if (hit) {
        this.gdrag = { id: hit.id, moved: false };
        this.onPick(hit.id);
      } else {
        this.gdrag = {
          pan: true,
          sx: mx,
          sy: my,
          px: this.gcam.px,
          py: this.gcam.py,
        };
      }
      return;
    }
    let hit: any = null;
    for (let i = this.wormPts.length - 1; i >= 0; i--) {
      const p = this.wormPts[i];
      if ((mx - p.sx) ** 2 + (my - p.sy) ** 2 <= p.r * p.r) {
        hit = p;
        break;
      }
    }
    if (hit) {
      this.onPick(hit.wid);
      return;
    }
    this.orbit = {
      mx,
      my,
      ry: this.camT.ry,
      rx: this.camT.rx,
      shift: e.shiftKey,
      px: this.camT.px,
      py: this.camT.py,
    };
  };

  private onMove = (e: MouseEvent) => {
    const rt = this.cv.getBoundingClientRect();
    const mx = e.clientX - rt.left,
      my = e.clientY - rt.top;
    const { view } = this.getState();
    if (view === "graph") {
      if (this.gdrag) {
        if (this.gdrag.pan) {
          this.gcam.px = this.gdrag.px + (mx - this.gdrag.sx);
          this.gcam.py = this.gdrag.py + (my - this.gdrag.sy);
        } else {
          const n = this.gnodes[this.gdrag.id];
          n.x = (mx - this.W / 2 - this.gcam.px) / this.gcam.scale;
          n.y = (my - this.H / 2 - this.gcam.py) / this.gcam.scale;
          n.vx = 0;
          n.vy = 0;
          this.gdrag.moved = true;
          this.genergy = 0.5;
        }
      } else {
        let h: string | null = null;
        for (let i = this.gPts.length - 1; i >= 0; i--) {
          const p = this.gPts[i];
          if ((mx - p.x) ** 2 + (my - p.y) ** 2 <= p.r * p.r) {
            h = p.id;
            break;
          }
        }
        this.onHover(h);
        this.cv.style.cursor = h ? "pointer" : "grab";
      }
      return;
    }
    if (this.orbit) {
      if (this.orbit.shift) {
        this.camT.px = this.orbit.px + (mx - this.orbit.mx);
        this.camT.py = this.orbit.py + (my - this.orbit.my);
      } else {
        this.camT.ry = this.orbit.ry + (mx - this.orbit.mx) * 0.008;
        this.camT.rx = Math.max(
          -0.2,
          Math.min(1.4, this.orbit.rx + (my - this.orbit.my) * 0.006),
        );
      }
    } else {
      let h: string | null = null;
      for (let i = this.wormPts.length - 1; i >= 0; i--) {
        const p = this.wormPts[i];
        if ((mx - p.sx) ** 2 + (my - p.sy) ** 2 <= p.r * p.r) {
          h = p.wid;
          break;
        }
      }
      this.onHover(h);
      this.cv.style.cursor = h ? "pointer" : "grab";
    }
  };

  private onUp = () => {
    if (this.gdrag && !this.gdrag.pan && !this.gdrag.moved) {
      this.onPick(this.gdrag.id);
    }
    this.orbit = null;
    this.gdrag = null;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rt = this.cv.getBoundingClientRect();
    const mx = e.clientX - rt.left,
      my = e.clientY - rt.top;
    const f = e.deltaY < 0 ? 1.1 : 0.9;
    const { view } = this.getState();
    if (view === "graph") {
      // 커서 아래 월드 좌표가 고정되도록 zoom (zoom-to-cursor)
      const old = this.gcam.scale;
      const next = Math.max(0.3, Math.min(3.2, old * f));
      const k = next / old;
      const cx = mx - this.W / 2,
        cy = my - this.H / 2;
      this.gcam.px = cx - (cx - this.gcam.px) * k;
      this.gcam.py = cy - (cy - this.gcam.py) * k;
      this.gcam.scale = next;
    } else {
      // 웜: 투영 중심(W/2+px, H/2+24+py) 기준으로 커서 고정 근사
      const old = this.camT.dist;
      const next = Math.max(0.5, Math.min(3.2, old * f));
      const k = next / old;
      const cx = mx - this.W / 2,
        cy = my - (this.H / 2 + 24);
      this.camT.px = cx - (cx - this.camT.px) * k;
      this.camT.py = cy - (cy - this.camT.py) * k;
      this.camT.dist = next;
    }
  };

  private bind() {
    this.cv.addEventListener("mousedown", this.onDown);
    window.addEventListener("mousemove", this.onMove);
    window.addEventListener("mouseup", this.onUp);
    this.cv.addEventListener("wheel", this.onWheel, { passive: false });
  }
  private unbind() {
    this.cv.removeEventListener("mousedown", this.onDown);
    window.removeEventListener("mousemove", this.onMove);
    window.removeEventListener("mouseup", this.onUp);
    this.cv.removeEventListener("wheel", this.onWheel);
  }
}
