import type { Claim, Entity, Relation, TrackInfo, User } from "../shared/types";
import { canSee as sharedCanSee, neighbors } from "../shared/permissions";

export { levelOf } from "../shared/model";

export interface SelCtx {
  claims: Claim[];
  entitiesById: Record<string, Entity>;
  relations: Relation[];
  tracks: Record<string, TrackInfo>;
  usersById: Record<string, User>;
  user: User;
}

export function trackColor(ctx: SelCtx, t: string): string {
  return ctx.tracks[t]?.color ?? "#888";
}
export function trackName(ctx: SelCtx, t: string): string {
  return ctx.tracks[t]?.name ?? t;
}
export function trackIcon(ctx: SelCtx, t: string): string {
  return ctx.tracks[t]?.icon ?? "•";
}

export function canSee(ctx: SelCtx, c: Claim): boolean {
  return sharedCanSee(c, ctx.user, ctx.entitiesById);
}

export function visibleClaims(ctx: SelCtx): Claim[] {
  return ctx.claims.filter((c) => canSee(ctx, c));
}

/** 엔티티의 현재 상태 클레임: 속성별 최신 1개, 단 conflict가 있으면 모두 노출 */
export function curClaims(ctx: SelCtx, entityId: string): Claim[] {
  const cs = ctx.claims
    .filter((c) => c.entityId === entityId && canSee(ctx, c))
    .sort((a, b) => a.createdAt - b.createdAt);
  const byAttr: Record<string, Claim[]> = {};
  cs.forEach((c) => (byAttr[c.attr] ??= []).push(c));
  const out: Claim[] = [];
  Object.values(byAttr).forEach((list) => {
    if (list.some((x) => x.trust === "conflict")) list.forEach((x) => out.push(x));
    else out.push(list[list.length - 1]);
  });
  return out;
}

export function workVisible(ctx: SelCtx, entityId: string): boolean {
  return ctx.claims.some((c) => c.entityId === entityId && canSee(ctx, c));
}

export function hiddenCount(ctx: SelCtx, entityId: string): number {
  return ctx.claims.filter(
    (c) =>
      c.entityId === entityId && !canSee(ctx, c) && c.status === "promoted",
  ).length;
}

export function visibleEntityIds(ctx: SelCtx): string[] {
  return Object.keys(ctx.entitiesById).filter((id) => workVisible(ctx, id));
}

export interface WorkSet {
  owned: Set<string>;
  mine: Set<string>;
  related: Set<string>;
}

export function myWorkSet(ctx: SelCtx): WorkSet {
  const owned = new Set<string>();
  Object.values(ctx.entitiesById).forEach((e) => {
    if (e.ownerId === ctx.user.id) owned.add(e.id);
  });
  const mine = new Set<string>(owned);
  ctx.claims.forEach((c) => {
    if (c.authorId === ctx.user.id) mine.add(c.entityId);
  });
  const related = new Set<string>(mine);
  ctx.relations.forEach((r) => {
    if (r.label === "담당") return;
    if (mine.has(r.fromId)) related.add(r.toId);
    if (mine.has(r.toId)) related.add(r.fromId);
  });
  return { owned, mine, related };
}

export function topMineWork(ctx: SelCtx): string | null {
  const { mine } = myWorkSet(ctx);
  let best: string | null = null;
  let bi = -1;
  mine.forEach((wid) => {
    if (!workVisible(ctx, wid)) return;
    const mx = Math.max(
      0,
      ...ctx.claims
        .filter((c) => c.entityId === wid && canSee(ctx, c))
        .map((c) => c.importance),
    );
    if (mx > bi) {
      bi = mx;
      best = wid;
    }
  });
  return best;
}

export type Disp = "full" | "rel" | "dim";

export function workDisplay(
  ctx: SelCtx,
  focusMode: "all" | "mine" | "focus",
  entityId: string,
): Disp {
  if (focusMode === "all") return "full";
  const { mine, related } = myWorkSet(ctx);
  if (focusMode === "mine") {
    if (mine.has(entityId)) return "full";
    if (related.has(entityId)) return "rel";
    return "dim";
  }
  // focus
  if (!mine.has(entityId)) return "dim";
  const maxImp = Math.max(
    0,
    ...ctx.claims
      .filter((c) => c.entityId === entityId && canSee(ctx, c))
      .map((c) => c.importance),
  );
  const hasBlocker = ctx.claims.some(
    (c) => c.entityId === entityId && c.attr === "블로커" && canSee(ctx, c),
  );
  if (maxImp >= 0.6 || hasBlocker) return "full";
  if (entityId === topMineWork(ctx)) return "full";
  return "rel";
}

export function entityName(ctx: SelCtx, id: string): string {
  return ctx.entitiesById[id]?.name ?? id;
}
export function pname(ctx: SelCtx, id: string): string {
  return ctx.usersById[id]?.name ?? id;
}
export function relatedNeighbors(ctx: SelCtx, id: string): string[] {
  return neighbors(id, ctx.relations);
}
