import type { AskResult, AgentMeta } from "../../shared/types";
import type { SelCtx } from "../selectors";
import { toolCall, HAS_KEY, MODEL } from "../llm/client";
import { pickClaims, serialize, visibleCount, filterIds } from "../llm/retrieve";
import { fallbackAsk } from "./fallbacks";

// ── 질문 답변 에이전트 ──
const SYSTEM = `너는 SECA 조직 온톨로지 보드의 "질문 답변 에이전트"다.
주어진 클레임(사실 단위)만 근거로 한국어로 답한다.

규칙:
- 클레임에 없는 사실·수치는 절대 만들지 않는다. 모르면 모른다고 한다.
- summary는 질의에 대한 2~3문장의 핵심 답변.
- 각 point(근거)에는 사용한 claim_ids를 반드시 넣는다. 빈 배열 금지.
- 같은 사안에 충돌(trust=conflict)하는 클레임이 있으면 양쪽 수치를 모두 언급한다.
- 가장 중요도(imp)가 높고 최신인 클레임을 우선한다.`;

const TOOL = {
  name: "answer",
  description: "주어진 클레임만 근거로 질의에 답한다",
  input_schema: {
    type: "object" as const,
    properties: {
      summary: { type: "string", description: "질의에 대한 2-3문장 한국어 답변" },
      points: {
        type: "array",
        description: "근거 항목. 각 항목은 사용한 claim_ids를 포함한다.",
        items: {
          type: "object",
          properties: {
            text: { type: "string" },
            claim_ids: { type: "array", items: { type: "number" } },
          },
          required: ["text", "claim_ids"],
        },
      },
    },
    required: ["summary", "points"],
  },
};

export async function askAgent(
  sel: SelCtx,
  query: string,
): Promise<{ result: AskResult; meta: AgentMeta }> {
  const claims = pickClaims(sel, query);
  const allowed = new Set(claims.map((c) => c.id));
  const meta: AgentMeta = {
    usedClaimIds: claims.map((c) => c.id),
    visibleCount: visibleCount(sel),
    fallback: false,
    model: MODEL,
  };
  if (!HAS_KEY) {
    return { result: fallbackAsk(sel, query, claims), meta: { ...meta, fallback: true } };
  }
  try {
    const raw = await toolCall<any>({
      system: SYSTEM,
      user: `질의: ${query}\n\n클레임:\n${serialize(sel, claims)}`,
      tool: TOOL,
      maxTokens: 1200,
    });
    const result: AskResult = {
      summary: raw.summary ?? "",
      points: (raw.points ?? []).map((p: any) => ({
        text: p.text ?? "",
        claimIds: filterIds(p.claim_ids, allowed),
      })),
    };
    return { result, meta };
  } catch (e) {
    return { result: fallbackAsk(sel, query, claims), meta: { ...meta, fallback: true } };
  }
}
