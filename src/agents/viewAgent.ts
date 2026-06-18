import type { AgentMeta, ViewCommand } from "../../shared/types";
import type { SelCtx } from "../selectors";
import { toolCall, HAS_KEY, MODEL } from "../llm/client";
import { visibleCount } from "../llm/retrieve";

// ── 그래프/뷰 조절 에이전트 ──
const SYSTEM = `너는 SECA 워크 보드의 "뷰 조절 에이전트"다.
사용자의 자연어 요청을 보드 카메라/필터 명령으로 변환한다.

view 종류:
- worm: ISO 입체 웜 뷰(기본)
- front: 정면 (진행 × 중요도 평면)
- top: 위에서 (진행 × 트랙 평면)
- graph: 관계 네트워크 그래프
focus_mode:
- all: 전사 모든 업무
- mine: 내 담당/관심만 선명
- focus: 내 중요 업무만 선명
규칙:
- 요청에 해당하는 항목만 채우고, 바꾸지 않을 항목은 null.
- 특정 업무를 보고 싶다는 요청이면 focus_entity_id에 목록의 id를 넣는다.
- explanation은 무엇을 적용했는지 1문장 한국어.`;

const TOOL = {
  name: "set_view",
  description: "보드 뷰/필터/포커스를 설정한다",
  input_schema: {
    type: "object" as const,
    properties: {
      view: { type: ["string", "null"], enum: ["worm", "front", "top", "graph", null] },
      focus_mode: { type: ["string", "null"], enum: ["all", "mine", "focus", null] },
      focus_entity_id: { type: ["string", "null"] },
      explanation: { type: "string" },
    },
    required: ["explanation"],
  },
};

export async function viewAgent(
  sel: SelCtx,
  query: string,
): Promise<{ result: ViewCommand; meta: AgentMeta }> {
  const meta: AgentMeta = {
    usedClaimIds: [],
    visibleCount: visibleCount(sel),
    fallback: false,
    model: MODEL,
  };
  if (!HAS_KEY) return { result: fallbackView(sel, query), meta: { ...meta, fallback: true } };

  const entityList = Object.values(sel.entitiesById)
    .filter((e) => e.etype !== "account")
    .map((e) => `${e.id} | ${e.name}`)
    .join("\n");
  try {
    const raw = await toolCall<any>({
      system: SYSTEM,
      user: `엔티티 목록(id | 이름):\n${entityList}\n\n요청: ${query}`,
      tool: TOOL,
      maxTokens: 400,
    });
    const fid =
      raw.focus_entity_id && sel.entitiesById[raw.focus_entity_id]
        ? raw.focus_entity_id
        : null;
    return {
      result: {
        view: raw.view ?? null,
        focusMode: raw.focus_mode ?? null,
        focusEntityId: fid,
        explanation: raw.explanation ?? "적용했습니다.",
      },
      meta,
    };
  } catch (e) {
    return { result: fallbackView(sel, query), meta: { ...meta, fallback: true } };
  }
}

export function fallbackView(sel: SelCtx, query: string): ViewCommand {
  let view: ViewCommand["view"] = null;
  let focusMode: ViewCommand["focusMode"] = null;
  let applied = "ISO 웜";
  if (/관계|연결|네트워크|graph/i.test(query)) {
    view = "graph";
    applied = "관계 그래프";
  } else if (/정면|front/i.test(query)) {
    view = "front";
    applied = "정면 (진행×중요도)";
  } else if (/위에서|위|top/i.test(query)) {
    view = "top";
    applied = "위에서 (진행×트랙)";
  } else if (/iso|입체|기본|웜/i.test(query)) {
    view = "worm";
    applied = "ISO 웜";
  }
  if (/집중/.test(query)) {
    focusMode = "focus";
    applied = "집중 모드";
  } else if (/내 업무|담당/.test(query)) {
    focusMode = "mine";
    applied = "내 업무";
  } else if (/전체|모두/.test(query)) {
    focusMode = "all";
    applied = "전체 보기";
  }
  const ent = Object.values(sel.entitiesById).find(
    (e) => e.etype !== "account" && query.includes(e.name),
  );
  return {
    view,
    focusMode,
    focusEntityId: ent?.id ?? null,
    explanation: applied + (ent ? ` · ${ent.name} 강조` : ""),
  };
}
