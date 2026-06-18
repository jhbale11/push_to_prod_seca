import type { Claim } from "../../shared/types";
import {
  canSee,
  visibleClaims,
  entityName,
  pname,
  relatedNeighbors,
  type SelCtx,
} from "../selectors";

/** 한빛 등 특정 엔티티의 파급 사슬 (2홉) */
function relatedChain(sel: SelCtx, rootId: string): Set<string> {
  const chain = new Set<string>([rootId]);
  for (let hop = 0; hop < 2; hop++) {
    for (const id of [...chain]) {
      for (const n of relatedNeighbors(sel, id)) chain.add(n);
    }
  }
  return chain;
}

/**
 * LLM에 넣을 클레임을 권한 필터 + 질의별 결정적 선별로 고른다.
 * 권한은 여기(클라이언트 결정적 로직)에서 강제하며 프롬프트로 위임하지 않는다.
 */
export function pickClaims(sel: SelCtx, query: string): Claim[] {
  const vis = sel.claims.filter(
    (c) => canSee(sel, c) && c.status === "promoted",
  );

  if (/투자자|ir|런웨이|mrr|arr|지표/i.test(query)) {
    return vis.filter(
      (c) =>
        sel.entitiesById[c.entityId]?.etype === "metric" ||
        (c.cited ?? []).includes("6월 투자자 업데이트") ||
        c.entityId === "cm_investor_update",
    );
  }
  if (/블로커|리스크|위험|막/.test(query)) {
    return vis.filter(
      (c) => c.attr === "블로커" || c.attr === "리스크" || c.importance >= 0.8,
    );
  }
  if (/한빛/.test(query)) {
    const chain = relatedChain(sel, "d_hanbit");
    return vis.filter((c) => chain.has(c.entityId));
  }
  if (/안\s?맞|어긋|불일치|모순|충돌/.test(query)) {
    return vis.filter((c) =>
      [
        "m_new_contracts",
        "m_recognized_revenue",
        "cm_investor_update",
        "d_hanbit",
      ].includes(c.entityId),
    );
  }
  const kw = query
    .replace(/[?？.]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 1);
  const hits = vis.filter((c) =>
    kw.some(
      (w) =>
        c.val.includes(w) ||
        c.attr.includes(w) ||
        (sel.entitiesById[c.entityId]?.name ?? "").includes(w),
    ),
  );
  if (hits.length < 3) {
    return vis.slice().sort((a, b) => b.importance - a.importance).slice(0, 12);
  }
  return hits;
}

export function visibleCount(sel: SelCtx): number {
  return visibleClaims(sel).length;
}

/** 클레임을 LLM 컨텍스트 문자열로 직렬화 */
export function serialize(sel: SelCtx, claims: Claim[]): string {
  return claims
    .map(
      (c) =>
        `[c-${c.id}] ${entityName(sel, c.entityId)} · ${c.attr} ${
          c.oldVal ? c.oldVal + "→" : ""
        }${c.val} (${pname(sel, c.authorId)}, vis${c.vis}, trust=${c.trust})`,
    )
    .join("\n");
}

/** 인용 검증: 허용된 claim id만 남긴다 (환각 차단) */
export function filterIds(ids: number[] | undefined, allowed: Set<number>): number[] {
  return (ids ?? []).filter((id) => allowed.has(id));
}
