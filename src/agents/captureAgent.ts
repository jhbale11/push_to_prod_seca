import type { AgentMeta, CaptureResult, CaptureTarget, Vis } from "../../shared/types";
import type { SelCtx } from "../selectors";
import { toolCall, HAS_KEY, MODEL } from "../llm/client";
import { visibleCount } from "../llm/retrieve";

// ── 지식 입력 에이전트 ──
const SYSTEM = `너는 SECA 조직 온톨로지 보드의 "지식 입력 에이전트"다.
사용자가 올린 원문(이메일·슬랙·주간보고·CSV·메모)을 받아, 구조화된 클레임(사실 단위)으로 변환해 온톨로지에 기록한다.

규칙:
- 한 문서가 여러 업무를 다루면 targets를 여러 개로 나눈다. (예: 주간보고/파이프라인은 딜마다 하나의 target)
- 각 target이 기존 업무에 해당하면 제공된 엔티티 목록의 id를 entity_id에 넣는다. 없으면 entity_id=null로 두고 new_entity_name/track/type을 제안한다.
- 각 claim: attr(속성: 단계/규모/확률/조건/일정/블로커/리스크/진행률/정확도/현재값 등), val(값), old_val(이전 값이 명시되면 그 값, 아니면 null), vis(공개범위 1=팀 2=관리자/리드 3=임원·재무), importance(0~1), src(원문에서 근거가 된 한 줄 인용).
- 금액·매출·런웨이·원가·딜 규모/조건은 vis=3. 딜 단계/확률/이슈/CS는 vis=2. 개발 세부/경미는 vis=1.
- 같은 attr에 경쟁값(예: 체결확률 50% vs 70%)이 있으면 각각 별도 claim으로 남긴다.
- 원문에 없는 사실은 만들지 않는다.`;

const TRACKS = ["sales", "ml", "platform", "cs", "exec", "mktg"];
const ETYPES = ["deal", "project", "issue", "metric", "campaign"];

const CLAIM_SCHEMA = {
  type: "object",
  properties: {
    attr: { type: "string" },
    val: { type: "string" },
    old_val: { type: ["string", "null"] },
    vis: { type: "number", enum: [1, 2, 3] },
    importance: { type: "number" },
    src: { type: "string", description: "원문 근거 한 줄 인용" },
  },
  required: ["attr", "val", "vis", "importance"],
};

const TOOL = {
  name: "capture",
  description: "원문을 여러 업무의 구조화된 클레임으로 변환한다",
  input_schema: {
    type: "object" as const,
    properties: {
      targets: {
        type: "array",
        items: {
          type: "object",
          properties: {
            entity_id: { type: ["string", "null"] },
            new_entity_name: { type: ["string", "null"] },
            new_entity_track: { type: ["string", "null"], enum: [...TRACKS, null] },
            new_entity_type: { type: ["string", "null"], enum: [...ETYPES, null] },
            claims: { type: "array", items: CLAIM_SCHEMA },
          },
          required: ["claims"],
        },
      },
      note: { type: "string", description: "무엇을 어디에 기록했는지 1문장" },
    },
    required: ["targets", "note"],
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
      }\n\n원문:\n${text.slice(0, 8000)}`,
      tool: TOOL,
      maxTokens: 3000,
    });
    const targets: CaptureTarget[] = (raw.targets ?? [])
      .map((t: any) => {
        const validId = t.entity_id && sel.entitiesById[t.entity_id] ? t.entity_id : null;
        return {
          entityId: validId,
          newEntityName: validId ? null : (t.new_entity_name ?? null),
          newEntityTrack: validId ? null : (t.new_entity_track ?? null),
          newEntityType: validId ? null : (t.new_entity_type ?? null),
          claims: (t.claims ?? []).map((c: any) => ({
            attr: String(c.attr ?? "진행"),
            val: String(c.val ?? ""),
            oldVal: c.old_val ?? null,
            vis: clampVis(c.vis),
            importance: typeof c.importance === "number" ? c.importance : 0.55,
            src: c.src,
          })),
        };
      })
      .filter((t: CaptureTarget) => t.claims.length > 0);
    if (!targets.length) return { result: fallbackCapture(sel, text), meta };
    return { result: { targets, note: raw.note ?? "기록했습니다." }, meta };
  } catch (e) {
    return { result: fallbackCapture(sel, text), meta: { ...meta, fallback: true } };
  }
}

// 규칙 기반 폴백 (키 없음/실패 시) — 단일 업무로 기록
export function fallbackCapture(sel: SelCtx, text: string): CaptureResult {
  const comb = text;
  const entity = Object.values(sel.entitiesById).find(
    (x) => x.etype !== "account" && comb.includes(x.name),
  );
  const claims: CaptureTarget["claims"] = [];
  const push = (attr: string, val: string, vis: Vis, importance: number) =>
    claims.push({ attr, val, oldVal: null, vis, importance, src: comb.slice(0, 60) });

  if (/(\d+억|규모|매출)/.test(comb)) push("규모", (comb.match(/\d+억/) || ["변경"])[0], 3, 0.75);
  if (/(협상|PoC|체결|제안|온보딩|착수)/.test(comb))
    push("단계", (comb.match(/협상|PoC|체결|제안|온보딩|착수/) || ["진행"])[0], 2, 0.6);
  if (/(블로커|이슈|지연|막힘|온프레|요구|미발행)/.test(comb)) push("블로커", comb.slice(0, 26), 2, 0.82);
  if (/(미팅|일정|마감|예정|기한)/.test(comb)) push("일정", comb.slice(0, 22), 2, 0.6);
  if (!claims.length) push("진행", comb.slice(0, 26) || "메모", 2, 0.55);

  const m = entity
    ? null
    : (comb.match(/[가-힣A-Za-z]+(물산|금융|테크|제약|허니컴|모델|API|평가|과제)/) || [])[0];
  return {
    targets: [
      {
        entityId: entity?.id ?? null,
        newEntityName: entity ? null : m || comb.slice(0, 12) || "새 업무",
        newEntityTrack: entity ? null : ((sel.user.tracks?.[0] as any) ?? "platform"),
        newEntityType: entity ? null : "project",
        claims,
      },
    ],
    note: entity ? `${entity.name}에 기록` : "새 업무로 기록",
  };
}
