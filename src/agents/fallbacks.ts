import type {
  AskResult,
  Claim,
  ExtractFormat,
  ExtractResult,
} from "../../shared/types";
import { entityName, pname, type SelCtx } from "../selectors";

export function fallbackAsk(
  sel: SelCtx,
  query: string,
  claims: Claim[],
): AskResult {
  const byImp = claims.slice().sort((a, b) => b.importance - a.importance);
  let summary = "";
  if (/블로커|리스크|위험|막/.test(query)) {
    const blk = claims.filter((c) => c.attr === "블로커" || c.attr === "리스크");
    summary = `현재 진행을 막는 블로커·리스크가 ${blk.length}건입니다. 가장 시급한 것은 ${
      byImp[0] ? entityName(sel, byImp[0].entityId) + "의 " + byImp[0].val : "없음"
    }입니다.`;
  } else if (/한빛/.test(query)) {
    const sizes = claims.filter((c) => c.attr === "규모");
    summary = `한빛물산 AI도입은 협상 단계이며 규모가 ${sizes
      .map((c) => (c.oldVal ? c.oldVal + "→" : "") + c.val)
      .join(" ")}으로 조정되었습니다. 이 변화가 ARR 전망과 투자자 업데이트로 파급됩니다.`;
  } else if (/안\s?맞|어긋|불일치|모순|충돌/.test(query)) {
    summary =
      "영업은 신규 계약 3건으로, 재무는 매출 인식 2건으로 집계해 숫자가 어긋납니다. 한빛물산이 7월로 밀려 재무 인식에서 빠진 것이 원인입니다. 또한 한빛 체결확률을 민수는 50%, 서연은 70%로 다르게 봅니다.";
  } else if (/투자자|ir|런웨이|mrr|arr|지표/i.test(query)) {
    summary = `투자자 업데이트 핵심 지표를 ${claims.length}건의 클레임으로 정리했습니다.`;
  } else {
    summary = `${claims.length}건의 클레임을 정리했습니다.`;
  }
  const points = byImp.slice(0, 5).map((c) => ({
    text: `${entityName(sel, c.entityId)} · ${c.attr} ${
      c.oldVal ? c.oldVal + "→" : ""
    }${c.val}`,
    claimIds: [c.id],
  }));
  return { summary, points };
}

export function fallbackExtract(
  sel: SelCtx,
  _query: string,
  fmt: ExtractFormat,
  claims: Claim[],
): ExtractResult {
  const byEntity: Record<string, Claim[]> = {};
  claims.forEach((c) => (byEntity[c.entityId] ??= []).push(c));
  const title = "업무 현황 정리";

  if (fmt === "pdf") {
    return {
      format: "pdf",
      spec: {
        title,
        subtitle: `SECA · ${sel.user.name} 권한`,
        sections: Object.entries(byEntity)
          .slice(0, 6)
          .map(([eid, cs]) => {
            const latest = cs.slice().sort((a, b) => b.createdAt - a.createdAt)[0];
            return {
              entityId: eid,
              summary: `현재 ${latest.attr} ${latest.val} 상태입니다.`,
              bullets: cs
                .slice(0, 3)
                .map((c) => `${c.attr}: ${c.oldVal ? c.oldVal + " → " : ""}${c.val}`),
              claimIds: cs.map((c) => c.id),
            };
          }),
      },
    };
  }
  if (fmt === "csv") {
    return {
      format: "csv",
      spec: {
        columns: ["업무", "속성", "값", "담당", "중요도"],
        rows: claims.slice(0, 30).map((c) => ({
          cells: [
            entityName(sel, c.entityId),
            c.attr,
            c.val,
            pname(sel, c.authorId),
            String(Math.round(c.importance * 100)),
          ],
          claimIds: [c.id],
        })),
      },
    };
  }
  // ppt
  return {
    format: "ppt",
    spec: {
      title,
      slides: Object.entries(byEntity)
        .slice(0, 5)
        .map(([eid, cs]) => ({
          title: entityName(sel, eid),
          chips: [sel.entitiesById[eid]?.track ?? ""],
          bullets: cs
            .slice(0, 4)
            .map((c) => `${c.attr}: ${c.oldVal ? c.oldVal + "→" : ""}${c.val}`),
          claimIds: cs.map((c) => c.id),
        })),
    },
  };
}
