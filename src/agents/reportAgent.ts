import type {
  AgentMeta,
  ExtractFormat,
  ExtractResult,
  ExtractSpec,
} from "../../shared/types";
import type { SelCtx } from "../selectors";
import { toolCall, HAS_KEY, MODEL } from "../llm/client";
import { pickClaims, serialize, visibleCount, filterIds } from "../llm/retrieve";
import { fallbackExtract } from "./fallbacks";

// ── 보고서 추출 에이전트 (pdf / csv / ppt) ──
const SYSTEM_BASE = `너는 SECA 조직 온톨로지 보드의 "보고서 추출 에이전트"다.
주어진 클레임만 근거로 요청한 양식의 구조를 만든다.

규칙:
- 클레임에 없는 사실은 생성하지 않는다.
- 각 항목(section/row/slide)에 사용한 claim_ids(숫자)를 반드시 넣는다.
- entity_id는 클레임에 등장한 엔티티 id를 그대로 쓴다.
- 한국어로, 보고 받는 사람이 바로 읽을 수 있게 간결하게.
- 중복을 피하고 중요도가 높은 항목을 앞에 둔다.`;

const FMT_GUIDE: Record<ExtractFormat, string> = {
  pdf: "양식: 문서형 보고서. title, 선택적 subtitle, 그리고 업무별 section(요약문 summary + 핵심 bullets 2~4개).",
  csv: "양식: 표(스프레드시트). columns(머리행)와 rows를 만든다. 각 row의 cells는 columns와 같은 순서/개수. 숫자·상태가 한눈에 비교되도록.",
  ppt: "양식: 발표 슬라이드. title(표지용)과 slides 배열. 각 slide는 title, chips(트랙/상태 태그 1~3개), bullets 2~4개.",
};

const TOOL_SCHEMA: Record<ExtractFormat, any> = {
  pdf: {
    type: "object",
    properties: {
      title: { type: "string" },
      subtitle: { type: "string" },
      sections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            entity_id: { type: "string" },
            summary: { type: "string" },
            bullets: { type: "array", items: { type: "string" } },
            claim_ids: { type: "array", items: { type: "number" } },
          },
          required: ["entity_id", "summary", "bullets", "claim_ids"],
        },
      },
    },
    required: ["title", "sections"],
  },
  csv: {
    type: "object",
    properties: {
      columns: { type: "array", items: { type: "string" } },
      rows: {
        type: "array",
        items: {
          type: "object",
          properties: {
            cells: { type: "array", items: { type: "string" } },
            claim_ids: { type: "array", items: { type: "number" } },
          },
          required: ["cells", "claim_ids"],
        },
      },
    },
    required: ["columns", "rows"],
  },
  ppt: {
    type: "object",
    properties: {
      title: { type: "string" },
      slides: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            chips: { type: "array", items: { type: "string" } },
            bullets: { type: "array", items: { type: "string" } },
            claim_ids: { type: "array", items: { type: "number" } },
          },
          required: ["title", "chips", "bullets", "claim_ids"],
        },
      },
    },
    required: ["title", "slides"],
  },
};

function normalize(fmt: ExtractFormat, raw: any, allowed: Set<number>): ExtractSpec {
  if (fmt === "pdf") {
    return {
      title: raw.title ?? "보고서",
      subtitle: raw.subtitle,
      sections: (raw.sections ?? []).map((s: any) => ({
        entityId: s.entity_id ?? "",
        summary: s.summary ?? "",
        bullets: s.bullets ?? [],
        claimIds: filterIds(s.claim_ids, allowed),
      })),
    };
  }
  if (fmt === "csv") {
    return {
      columns: raw.columns ?? [],
      rows: (raw.rows ?? []).map((r: any) => ({
        cells: r.cells ?? [],
        claimIds: filterIds(r.claim_ids, allowed),
      })),
    };
  }
  return {
    title: raw.title ?? "발표",
    slides: (raw.slides ?? []).map((s: any) => ({
      title: s.title ?? "",
      chips: s.chips ?? [],
      bullets: s.bullets ?? [],
      claimIds: filterIds(s.claim_ids, allowed),
    })),
  };
}

export async function reportAgent(
  sel: SelCtx,
  query: string,
  fmt: ExtractFormat,
): Promise<{ result: ExtractResult; meta: AgentMeta }> {
  const claims = pickClaims(sel, query);
  const allowed = new Set(claims.map((c) => c.id));
  const meta: AgentMeta = {
    usedClaimIds: claims.map((c) => c.id),
    visibleCount: visibleCount(sel),
    fallback: false,
    model: MODEL,
  };
  if (!HAS_KEY) {
    return {
      result: fallbackExtract(sel, query, fmt, claims),
      meta: { ...meta, fallback: true },
    };
  }
  try {
    const raw = await toolCall<any>({
      system: SYSTEM_BASE + "\n\n" + FMT_GUIDE[fmt],
      user: `질의: ${query}\n양식: ${fmt}\n\n클레임:\n${serialize(sel, claims)}`,
      tool: { name: "emit", description: `${fmt} 구조 생성`, input_schema: TOOL_SCHEMA[fmt] },
      maxTokens: 4096,
    });
    return { result: { format: fmt, spec: normalize(fmt, raw, allowed) }, meta };
  } catch (e) {
    return {
      result: fallbackExtract(sel, query, fmt, claims),
      meta: { ...meta, fallback: true },
    };
  }
}
