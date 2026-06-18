import type { Claim, User, Entity } from "./types";

/**
 * 권한 필터. 서버에서 LLM 컨텍스트를 거를 때 신뢰의 기준이 되고,
 * 클라이언트에서는 표시용으로 동일 로직을 미러링한다.
 */
export function canSee(
  c: Claim,
  user: User,
  entitiesById: Record<string, Entity>,
): boolean {
  const e = entitiesById[c.entityId];
  const etype = e ? e.etype : "";
  // pending/held: 작성자·소유자만, 단 대표는 못 봄(승인 전)
  if (c.status === "pending" || c.status === "held") {
    if (user.level >= 3) return false;
    return c.authorId === user.id || (e && e.ownerId === user.id);
  }
  if (user.level >= 3) return true;
  // 재무 지표(metric)의 vis3는 대표·재무 전용
  if (etype === "metric" && c.vis >= 3) return false;
  if (c.vis >= 3) return user.level >= 2; // 그 외 vis3은 리드까지
  return true;
}

/** 관계 그래프 이웃 (담당 제외) */
export function neighbors(
  entityId: string,
  relations: { fromId: string; toId: string; label: string }[],
): string[] {
  const out = new Set<string>();
  for (const r of relations) {
    if (r.label === "담당") continue;
    if (r.fromId === entityId) out.add(r.toId);
    if (r.toId === entityId) out.add(r.fromId);
  }
  return [...out];
}
