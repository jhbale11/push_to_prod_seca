import type { AgentMeta, CaptureResult, Vis } from "../../shared/types";
import type { SelCtx } from "../selectors";
import { toolCall, HAS_KEY, MODEL } from "../llm/client";
import { visibleCount } from "../llm/retrieve";

// ── 지식 입력 에이전트 ──
const SYSTEM = `너는 SECA 조직 온톨로지 보드의 "지식 입력 에이전트"다.
사용자가 자유롭게 적은 진행 상황·회의 메모·첨부 요약을 받아, 구조화된 클레임(사실 단위)으로 변환한다.

규칙:
- 먼저 이 내용이 기존 업무(엔티티) 중 무엇에 해당하는지 판단한다. 제공된 엔티티 목록의 id 중에서만 고른다.
- 해당하는 기존 엔티티가 없으면 entity_id를 비우고 new_entity_name/track/type을 제안한다.
- 텍스트에서 추출 가능한 만큼 claims를 만든다. 한 메모에 여러 사실이 있으면 여러 claim으로 쪼갠다.
- 각 claim: attr(속성: 단계/규모/진행률/블로커/리스크/일정/성능/요청 등), val(값), old_val(이전 값이 명시되면, 아니면 null), vis(공개범위 1=팀 2=관리자 3=전사), importance(0~1 중요도).
- 금액·매출 같은 민감 정보는 vis를 높게(3), 일상 진행은 2.
- 없는 사실은 만들지 않는다.`;

const TRACKS = ["sales", "ml", "platform", "cs", "exec", "mktg"];
const ETYPES = ["deal", "project", "issue", "metric", "campaign", "account"];

const TOOL = {
  name: "capture",
  description: "메모를 구조화된 클레임으로 변환한다",
  input_schema: {
    type: "object" as const,
    properties: {
      entity_id: {
        type: ["string", "null"],
        description: "기존 엔티티 id (목록 중 하나) 또는 null(신규)",
      },
      new_entity_name: { type: ["string", "null"] },
      new_entity_track: { type: ["string", "null"], enum: [...TRACKS, null] },
      new_entity_type: { type: ["string", "null"], enum: [...ETYPES, null] },
      claims: {
        type: "array",
        items: {
          type: "object",
          properties: {
            attr: { type: "string" },
            val: { type: "string" },
            old_val: { type: ["string", "null"] },
            vis: { type: "number", enum: [1, 2, 3] },
            importance: { type: "number" },
          },
          required: ["attr", "val", "vis", "importance"],
        },
      },
      note: { type: "string", description: "무엇을 어디에 기록했는지 1문장" },
    },
    required: ["claims", "note"],
  },
};

function clampVis(v: any): Vis {
  const n = Math.round(Number(v) || 2);
  return (n < 1 ? 1 : n > 3 ? 3 : n) as Vis;
}

export async function captureAgent(
  sel: SelCtx,
  text: string,
): Promise<{ result: CaptureResult; meta: AgentMeta }> {
  const meta: AgentMeta = {
    usedClaimIds: [],
    visibleCount: visibleCount(sel),
    fallback: false,
    model: MODEL,
  };
  if (!HAS_KEY) return { result: fallbackCapture(sel, text), meta: { ...meta, fallback: true } };

  const entityList = Object.values(sel.entitiesById)
    .filter((e) => e.etype !== "account")
    .map((e) => `${e.id} | ${e.name} | ${e.track}/${e.etype}`)
    .join("\n");
  try {
    const raw = await toolCall<any>({
      system: SYSTEM,
      user: `엔티티 목록(id | 이름 | 트랙/유형):\n${entityList}\n\n작성자 기본 트랙: ${
        sel.user.tracks?.[0] ?? "platform"
      }\n\n메모:\n${text}`,
      tool: TOOL,
      maxTokens: 1500,
    });
    const validId =
      raw.entity_id && sel.entitiesById[raw.entity_id] ? raw.entity_id : null;
    const result: CaptureResult = {
      entityId: validId,
      newEntityName: validId ? null : raw.new_entity_name ?? null,
      newEntityTrack: validId ? null : (raw.new_entity_track ?? null),
      newEntityType: validId ? null : (raw.new_entity_type ?? null),
      claims: (raw.claims ?? []).map((c: any) => ({
        attr: String(c.attr ?? "진행"),
        val: String(c.val ?? ""),
        oldVal: c.old_val ?? null,
        vis: clampVis(c.vis),
        importance: typeof c.importance === "number" ? c.importance : 0.55,
      })),
      note: raw.note ?? "기록했습니다.",
    };
    if (!result.claims.length) return { result: fallbackCapture(sel, text), meta };
    return { result, meta };
  } catch (e) {
    return { result: fallbackCapture(sel, text), meta: { ...meta, fallback: true } };
  }
}

// 규칙 기반 폴백 (키 없음/실패 시)
export function fallbackCapture(sel: SelCtx, text: string): CaptureResult {
  const comb = text;
  const entity = Object.values(sel.entitiesById).find((x) => comb.includes(x.name));
  const claims: CaptureResult["claims"] = [];
  const push = (attr: string, val: string, vis: Vis, importance: number) =>
    claims.push({ attr, val, oldVal: null, vis, importance });

  if (/(\d+억|규모|매출)/.test(comb)) push("규모", (comb.match(/\d+억/) || ["변경"])[0], 3, 0.75);
  if (/(협상|PoC|체결|제안|학습|배포|착수)/.test(comb))
    push("단계", (comb.match(/협상|PoC|체결|제안|학습|배포|착수/) || ["진행"])[0], 2, 0.6);
  if (/(블로커|이슈|지연|막힘|온프레|요구)/.test(comb)) push("블로커", comb.slice(0, 26), 2, 0.82);
  if (/(미팅|일정|마감|예정)/.test(comb)) push("일정", comb.slice(0, 22), 2, 0.6);
  if (/(진행|성능|개선|향상|달성)/.test(comb)) push("진행", comb.slice(0, 22), 2, 0.6);
  if (!claims.length) push("진행", comb.slice(0, 26) || "메모", 2, 0.55);

  const m = entity
    ? null
    : (comb.match(/[가-힣A-Za-z]+(물산|금융|테크|모델|API|모듈|파이프라인|평가|논문|과제)/) || [])[0];
  return {
    entityId: entity?.id ?? null,
    newEntityName: entity ? null : m || comb.slice(0, 12) || "새 업무",
    newEntityTrack: entity ? null : ((sel.user.tracks?.[0] as any) ?? "platform"),
    newEntityType: entity ? null : "project",
    claims,
    note: entity ? `${entity.name}에 기록` : "새 업무로 기록",
  };
}
