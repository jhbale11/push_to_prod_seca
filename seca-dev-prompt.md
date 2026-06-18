# SECA 프론트엔드 개발 프롬프트 (TypeScript + Claude API)

> Claude Code / 에이전트에 그대로 넣어 풀 구현을 지시하는 개발 프롬프트. 그래프 뷰·웜 뷰·채팅 UI·preset·우측 서브뷰가 온전히 동작하도록, 그리고 실제 Claude API가 안전하게(서버 경유) 붙도록 구성한다. 참조: seca-ts-frontend-SKILL.md(구성안), frontend-worm/SKILL.md(렌더 디테일), seca-demo-preset.html(동작 레퍼런스).

---

## 0. 에이전트에게 거는 최상위 지시 (먼저 붙여넣기)

```
SECA 온톨로지 워크 보드를 TypeScript로 구현한다. React(Vite) 프론트 +
얇은 Express(또는 Fastify) 서버 구조다. 실제 Claude API를 쓰되, SDK는
브라우저에서 기본 비활성화이고 API 키 노출을 막아야 하므로 절대 프론트에서
직접 호출하지 않는다. 프론트는 fetch('/api/llm')로 서버를 부르고, 서버에서만
@anthropic-ai/sdk로 Claude를 호출한다(dangerouslyAllowBrowser 사용 금지).

구현 대상 4영역이 모두 온전히 동작해야 한다:
(1) 웜 뷰  (2) 그래프 뷰  (3) 채팅 UI + preset  (4) 우측 서브뷰(통합 패널)

데이터 선별(어떤 클레임을 LLM에 넣을지)은 서버에서 권한 필터로 결정하고,
응답 생성만 Claude에 맡긴다. 권한은 SQL/필터로 강제하고 프롬프트로 위임하지
않는다. 아래 단계(STAGE)를 순서대로 구현하고, 각 단계의 수용 기준을 통과한
뒤 다음으로 넘어간다.
```

## 1. 프로젝트 구조

```
seca/
├─ package.json
├─ server/
│  ├─ index.ts        Express, /api/llm, /api/users, 정적 서빙
│  ├─ anthropic.ts    Claude 클라이언트 + 호출 함수(ask/compose/route)
│  ├─ retrieve.ts     canSee, pickClaims (권한 필터 + 선별)
│  └─ seed.ts         seca-dataset.json 로드 + 인덱싱
├─ src/
│  ├─ main.tsx
│  ├─ App.tsx         레이아웃 + 전역 상태
│  ├─ types.ts        공유 타입 (server와 동일 복사 또는 shared/)
│  ├─ api.ts          fetch 래퍼
│  ├─ presets.ts      PRESETS
│  ├─ state.ts        zustand 또는 useReducer 스토어
│  ├─ canvas/
│  │  ├─ WormView.tsx     웜 캔버스
│  │  ├─ GraphView.tsx    그래프 캔버스
│  │  ├─ render.ts        catmull3/project/stageColor 등 순수 함수
│  │  └─ camera.ts        뷰 프리셋(정면/위/관계)
│  ├─ chat/
│  │  ├─ ChatDock.tsx     모드 탭 + preset 칩 + 입력창
│  │  └─ PresetBar.tsx
│  └─ panel/
│     ├─ SidePanel.tsx    우측 통합 패널 라우터
│     ├─ LLMPhases.tsx    호출 단계 표시
│     ├─ AskResult.tsx    답변 + 출처 칩 + 컨텍스트 미리보기
│     ├─ ExtractPreview.tsx 양식별 프리뷰
│     └─ EntityPanel.tsx  엔티티 상세 + append-only 갱신 UI
└─ public/ (seca-dataset.json)
```

의존성: `@anthropic-ai/sdk`, `zod`(tool 스키마), `express`, `react`, `vite`. 요구사항: Node 20 LTS 이상.

## 2. 공유 타입 (src/types.ts ↔ server에서 재사용)

```typescript
export type Track = "sales" | "ml" | "platform" | "cs" | "exec" | "mktg";
export type EntityType = "deal" | "project" | "issue" | "metric" | "campaign" | "account";
export type Vis = 1 | 2 | 3;
export type Trust = "auto" | "confirmed" | "conflict";
export type ClaimStatus = "pending" | "promoted" | "held";
export interface Entity { id: string; name: string; etype: EntityType; track: Track; ownerId: string; }
export interface Relation { fromId: string; toId: string; label: string; }
export interface Claim {
  id: number; entityId: string; attr: string; val: string; oldVal: string | null;
  vis: Vis; authorId: string; sourceText: string; importance: number;
  trust: Trust; status: ClaimStatus; cited: string[]; createdAt: string;
}
export interface User { id: string; name: string; title: string; level: 1 | 2 | 3; }
export type ExtractFormat = "report" | "table" | "ppt" | "dashboard";
export type ViewMode = "worm" | "front" | "top" | "graph";
export type FocusMode = "all" | "mine" | "focus";
export type ChatMode = "ask" | "capture" | "extract" | "view";

export interface AskResult { summary: string; points: { text: string; claimIds: number[] }[]; }
export interface LLMResponse {
  mode: ChatMode; result: AskResult | { format: ExtractFormat; spec: unknown };
  usedClaimIds: number[]; visibleCount: number;   // 단계 표시용
}
```

---

## STAGE 1 — 서버 + 실제 Claude 연동 (먼저)

```
server/를 구현한다. 핵심은 Claude를 서버에서만 호출하고 권한 필터를
서버에서 강제하는 것. dangerouslyAllowBrowser 절대 사용 금지.
```

### server/anthropic.ts — Claude 호출 (tool use로 structured output)

Anthropic은 명시적 JSON 모드가 없으므로, input_schema가 있는 tool을 정의하고 tool_choice로 강제해 구조화 출력을 받는다.

```typescript
import Anthropic from "@anthropic-ai/sdk";
import type { Claim, AskResult, ExtractFormat } from "../src/types";

const client = new Anthropic();   // ANTHROPIC_API_KEY 환경변수 자동 사용
const MODEL = process.env.CLAUDE_MODEL ?? "claude-sonnet-4-6";  // 배포 시점 모델 확인

function serialize(claims: Claim[], names: (id: string) => string) {
  return claims.map(c =>
    `[c-${c.id}] ${names(c.entityId)} · ${c.attr} ${c.oldVal ? c.oldVal + "→" : ""}${c.val}` +
    ` (vis${c.vis}, trust=${c.trust})`).join("\n");
}

// ── 질문 응답 (ask) ──
const ASK_TOOL: Anthropic.Tool = {
  name: "answer",
  description: "주어진 클레임만 근거로 질의에 답한다",
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string" },
      points: {
        type: "array",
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

export async function askLLM(query: string, claims: Claim[], names: (id: string) => string): Promise<AskResult> {
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    tools: [ASK_TOOL],
    tool_choice: { type: "tool", name: "answer" },
    system:
      "주어진 클레임만 근거로 한국어로 답한다. 각 point에 사용한 claim_ids를 반드시 넣는다. " +
      "클레임에 없는 사실·수치는 만들지 않는다. 충돌(trust=conflict)하는 클레임이 있으면 양쪽을 모두 언급한다.",
    messages: [{ role: "user", content: `질의: ${query}\n\n클레임:\n${serialize(claims, names)}` }],
  });
  const block = res.content.find(b => b.type === "tool_use");
  const input = (block as Anthropic.ToolUseBlock).input as any;
  return {
    summary: input.summary,
    points: (input.points ?? []).map((p: any) => ({ text: p.text, claimIds: p.claim_ids ?? [] })),
  };
}

// ── 포맷 추출 (extract) ── format별 스키마는 FORMAT_SCHEMA로 분기
export async function composeFormat(query: string, fmt: ExtractFormat, claims: Claim[], names: (id: string) => string) {
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 4096,
    tools: [{ name: "emit", description: `${fmt} 구조 생성`, input_schema: FORMAT_SCHEMA[fmt] }],
    tool_choice: { type: "tool", name: "emit" },
    system: `다음 클레임만 근거로 ${fmt} 구조를 만든다. 각 항목에 claim_ids를 넣는다. 없는 사실은 생성 금지.`,
    messages: [{ role: "user", content: `질의: ${query}\n\n클레임:\n${serialize(claims, names)}` }],
  });
  const block = res.content.find(b => b.type === "tool_use") as Anthropic.ToolUseBlock;
  return { format: fmt, spec: block.input };
}
```

> 대안: 최신 SDK의 `client.messages.parse({ ..., output_config: { format: zodOutputFormat(schema, "answer") } })`를 쓰면 `parsed_output`으로 타입 안전한 결과를 바로 받는다. zod 스키마를 쓰고 싶으면 이 경로를 권장. 버전에 따라 API가 다르니 설치된 SDK의 docstring을 확인한다.

### server/retrieve.ts — 권한 필터 + 선별 (서버에서만 신뢰)

```typescript
import { CLAIMS, ENTITIES, USERS } from "./seed";
import type { Claim, User } from "../src/types";

export function canSee(c: Claim, u: User): boolean {
  const e = ENTITIES[c.entityId];
  if (c.status !== "promoted")
    return u.level < 3 && (c.authorId === u.id || e.ownerId === u.id);
  if (u.level >= 3) return true;
  if (e.etype === "metric" && c.vis >= 3) return false;   // 재무 지표는 대표·재무만
  if (c.vis >= 3) return u.level >= 2;
  return true;
}

export function pickClaims(query: string, u: User): Claim[] {
  const vis = CLAIMS.filter(c => canSee(c, u) && c.status === "promoted");
  if (/투자자|ir|런웨이|mrr|arr/i.test(query))
    return vis.filter(c => ENTITIES[c.entityId].etype === "metric"
                        || (c.cited ?? []).includes("6월 투자자 업데이트")
                        || c.entityId === "cm_investor_update");
  if (/블로커|리스크|위험|막/.test(query))
    return vis.filter(c => c.attr === "블로커" || c.attr === "리스크" || c.importance >= 0.8);
  if (/한빛/.test(query))
    return vis.filter(c => c.entityId === "d_hanbit" || RELATED["d_hanbit"]?.includes(c.entityId));
  if (/안\s?맞|어긋|불일치|모순/.test(query))
    return vis.filter(c => ["m_new_contracts","m_recognized_revenue","cm_investor_update","d_hanbit"].includes(c.entityId));
  const kw = query.split(/\s+/).filter(w => w.length > 1);
  return vis.filter(c => kw.some(w => c.val.includes(w) || c.attr.includes(w) || ENTITIES[c.entityId].name.includes(w)));
}
```

### server/index.ts — 엔드포인트

```typescript
import express from "express";
import { pickClaims, canSee } from "./retrieve";
import { askLLM, composeFormat } from "./anthropic";
import { CLAIMS, ENTITIES, USERS, entityName } from "./seed";

const app = express();
app.use(express.json());

app.get("/api/users", (_req, res) => res.json(Object.values(USERS)));

app.post("/api/llm", async (req, res) => {
  try {
    const { query, mode, format, userId } = req.body;
    const user = USERS[userId];
    if (!user) return res.status(400).json({ error: "unknown user" });
    const claims = pickClaims(query, user);                  // 권한+선별 (서버)
    const visibleCount = CLAIMS.filter(c => canSee(c, user)).length;
    if (mode === "extract") {
      const result = await composeFormat(query, format, claims, entityName);
      validateCitations(result.spec, claims);                // 환각 차단
      return res.json({ mode, result, usedClaimIds: claims.map(c => c.id), visibleCount });
    }
    const result = await askLLM(query, claims, entityName);
    validateCitations(result, claims);
    res.json({ mode: "ask", result, usedClaimIds: claims.map(c => c.id), visibleCount });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

app.use(express.static("dist"));   // Vite 빌드 정적 서빙
app.listen(3000);
```

**수용 기준 STAGE 1**: `curl -X POST /api/llm -d '{"query":"한빛물산 상황","mode":"ask","userId":"p_sujin"}'`가 summary+points(claim_ids 포함)를 반환한다. userId를 p_jihyun으로 바꾸면 재무 클레임이 포함되고 p_sujin이면 빠진다(권한 동작).

---

## STAGE 2 — 웜 뷰 (canvas/WormView)

```
캔버스로 웜 뷰를 구현한다. 웜 1개 = 업무 1개. 길이축=진행단계, 높이=중요도,
깊이(Z)=트랙. render.ts에 순수 함수로 분리(catmull3, project, stageColor,
roundedTube, workProgress). seca-demo-preset.html의 캔버스 로직을 TS로 포팅.
```

핵심 규칙(frontend-worm 스킬 상세):
- `catmull3()`는 x·y·z·imp·**stage를 함께 보간**한다. stage 누락 시 `stageColor`가 hsl(NaN)→addColorStop 에러. 반드시 보간.
- `stageColor(s)`: 파랑222°→보라270°→주황30° HSL. NaN/범위 방어(`clamp(s,0,1)`, isNaN→0.5).
- 마디: 원=일반 클레임, ◆마름모(주황)=블로커, 점선=pending, 주황링=conflict. 머리=진행방향 화살촉.
- 협업 커넥터(트랙 교차 관계): 평소 흐리게, 포커스 시 2홉 의존 사슬 강조.
- React에서는 `useRef<HTMLCanvasElement>` + `requestAnimationFrame` 루프. 상태(focusId, view, focus, user)가 바뀌면 다시 그린다.

```typescript
// WormView.tsx 골격
export function WormView() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { entities, claims, user, focusId, view, focus, setFocusId } = useStore();
  useEffect(() => {
    const cv = ref.current!; const ctx = cv.getContext("2d")!;
    let raf = 0;
    const draw = () => { renderWorms(ctx, { entities, claims, user, focusId, view, focus }); raf = requestAnimationFrame(draw); };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [entities, claims, user, focusId, view, focus]);
  // 클릭 → 히트 테스트 → setFocusId / panel
  return <canvas ref={ref} onClick={e => hitTest(e, setFocusId)} />;
}
```

**수용 기준 STAGE 2**: 웜들이 진행 단계에 따라 길이가 다르고 색이 파랑→주황으로 흐른다. 한빛 웜이 3억→2억 정체 마디(◆)를 보인다. 클릭하면 우측 패널에 엔티티가 뜬다. 콘솔에 hsl(NaN) 에러 없음.

---

## STAGE 3 — 그래프 뷰 (canvas/GraphView) + 서브뷰

```
관계 그래프(force-directed)를 구현한다. 노드=업무, 엣지=관계. 그리고 웜의
서브뷰(정면/위)를 카메라 프리셋으로 구현한다. 뷰 토글로 worm/front/top/graph
4개를 전환한다.
```

- 그래프: 반발(역제곱) + 스프링(관계) + 약한 중심 복원. 초기 80틱 선돌린 후 안정. 노드 진행률 링(테두리 호), 색=트랙, 크기=중요도, 블로커=주황점. 드래그·패닝·휠줌. 클릭 시 웜과 동일하게 의존 사슬 강조.
- 서브뷰: camera.ts에 프리셋. 정면=진행×중요도 평면(rx≈0.08), 위=진행×트랙(rx≈1.32). 단순 회전이 아니라 그 평면의 축 라벨을 그린다. 범례도 뷰별 교체.

```typescript
// camera.ts
export const CAMERA_PRESETS = {
  worm:  { rx: 0.42, ry: 0.6, dist: 1.0 },
  front: { rx: 0.08, ry: 0.0, dist: 1.05 },
  top:   { rx: 1.32, ry: 0.0, dist: 1.1 },
};   // graph는 별도 2D 레이아웃
```

뷰 전환 시 카메라를 lerp로 부드럽게 보간(cam → camT).

**수용 기준 STAGE 3**: 4개 뷰 토글이 동작하고, 그래프에서 한빛 노드 클릭 시 연결된 ARR·투자자업데이트가 강조된다. 정면/위 뷰에 축 라벨이 맞게 뜬다.

---

## STAGE 4 — 채팅 UI + preset (chat/)

```
채팅 독을 구현한다. 모드 탭(질문/기록/추출/뷰, 색 구분) + preset 칩 바
+ 입력창. preset 클릭 시 LLM 호출 단계를 우측 패널에 순차 표시하고
실제 /api/llm을 호출한다.
```

### presets.ts

```typescript
import type { ExtractFormat, ChatMode } from "./types";
export interface Preset {
  id: string; chip: string; pl: "권한" | "파급" | "모순";
  query: string; mode: ChatMode; format?: ExtractFormat; focus?: string;
}
export const PRESETS: Preset[] = [
  { id: "investor", chip: "투자자 업데이트 정리", pl: "권한", mode: "extract", format: "ppt",
    query: "이번 달 투자자 업데이트용으로 핵심 지표와 계약 현황을 정리해줘" },
  { id: "risk", chip: "지금 위험한 것", pl: "파급", mode: "ask",
    query: "지금 진행을 막고 있는 블로커와 리스크를 중요도순으로 정리해줘" },
  { id: "hanbit", chip: "한빛물산은 어떻게 돼가", pl: "파급", mode: "ask", focus: "d_hanbit",
    query: "한빛물산 AI도입 계약의 현재 상황과 회사에 미치는 영향을 설명해줘" },
  { id: "mismatch", chip: "숫자가 안 맞는 곳", pl: "모순", mode: "ask", focus: "cm_investor_update",
    query: "영업과 재무의 숫자가 어긋나는 부분이 있으면 찾아서 설명해줘" },
];
```

### preset 실행 (실제 호출 + 단계 표시)

```typescript
async function runPreset(p: Preset) {
  if (p.focus) store.setFocusId(p.focus);
  store.setPanel({ kind: "phases", phase: "permission", preset: p });  // ① 즉시
  await tick(450); store.setPhase("select");                          // ② 선별(서버가 함)
  await tick(400); store.setPhase("calling");                          // ③ 호출
  const resp = await api.llm({ query: p.query, mode: p.mode, format: p.format, userId: store.user.id });
  store.setPhase("done");
  if (p.mode === "extract") store.setPanel({ kind: "extract", ...resp.result, used: resp.usedClaimIds });
  else store.setPanel({ kind: "ask", ...resp.result, used: resp.usedClaimIds, visible: resp.visibleCount });
}
```

①②는 로컬 타이밍(UX), ③만 실제 await. 단계 메타에 visibleCount/usedClaimIds를 표시해 "권한 N건 중 M건을 LLM에 넣음"을 보여준다.

**수용 기준 STAGE 4**: preset 4개가 동작하고, 클릭 시 권한확인→선별→Claude호출→응답 단계가 순서대로 뜬다. 자유 입력도 같은 경로로 동작.

---

## STAGE 5 — 우측 통합 패널 (panel/)

```
우측 패널을 통합 라우터로 구현한다. 상태(kind)에 따라 분기:
phases | ask | extract | know(엔티티). 모드 배지로 현재 맥락 표시.
```

- **LLMPhases**: 4단계 + 스피너(③). visibleCount/usedClaimIds 메타.
- **AskResult**: summary + points(각 point에 [출처] 칩 → 클릭 시 해당 엔티티로 focusId 이동). "Claude에 보낸 클레임 N건 보기" 토글 → usedClaimIds 목록 + "권한 밖은 컨텍스트에 없음" 안내(권한 증명).
- **ExtractPreview**: 양식별 정확한 프리뷰(보고서=문서/엑셀=행번호·열머리/PPT=16:9슬라이드/대시보드=KPI카드) + 양식 전환 탭 + 출처 칩. 렌더러는 서버 파일 렌더와 동일 spec.
- **EntityPanel**: 현재 상태 클레임(중요도 막대) + 진행 타임라인(이력) + 연결(부서간 협업) + hidden count + **append-only 갱신 UI**(클레임 행 hover "갱신", "＋속성추가", "업무수정"). 갱신은 새 클레임 INSERT(덮어쓰기 아님), vis3 무권한이면 pending.

**수용 기준 STAGE 5**: 답변의 출처 칩 클릭이 웜에서 해당 노드로 이동한다. 컨텍스트 미리보기에서 권한별로 재무 클레임이 포함/제외된다. 엔티티 패널에서 클레임을 갱신하면 타임라인에 이력으로 쌓이고 웜이 갱신된다.

---

## STAGE 6 — 권한 전환 + 데모 마감

```
역할 전환 셀렉트(RoleSelect)를 구현하고, 전환 시 모든 뷰·패널이 즉시
권한에 맞게 갱신되게 한다. 같은 preset을 역할만 바꿔 재실행하면
LLM에 들어가는 클레임이 달라지는 걸 보여준다.
```

**수용 기준 STAGE 6**: 대표↔ML리드 전환 시 웜에서 재무 노드가 생기고 사라진다. "투자자 업데이트" preset을 대표로 하면 재무가 들어가고 직원으로 하면 빠진다(컨텍스트 미리보기로 확인). 5분 데모 시나리오가 끊김 없이 통과.

---

## 핵심 주의사항 (반복 강조)

- **Claude는 서버에서만.** dangerouslyAllowBrowser 사용 금지. 프론트는 fetch만.
- **권한은 서버 필터.** pickClaims/canSee가 서버에서 클레임을 거른 뒤 LLM에 넣는다. 프론트 필터는 표시용일 뿐.
- **structured output은 tool use.** input_schema 있는 tool + tool_choice 강제. 또는 최신 SDK의 messages.parse + zodOutputFormat.
- **인용 검증.** LLM이 낸 claim_ids가 pickClaims 결과에 있는지 서버가 재확인(validateCitations). 없으면 제거.
- **append-only.** 갱신은 INSERT. 절대 덮어쓰지 않는다.
- **catmull3 stage 보간 필수.** 안 하면 색 NaN 에러.
- **모델명 확인.** CLAUDE_MODEL 환경변수로 두고 배포 시점 최신 모델로 설정(claude-sonnet/opus 계열).
- **타임아웃/폴백.** 실제 호출이 느리거나 실패하면 preset별 캐시 응답으로 폴백(출처 칩은 동일 동작). 데모 안정성.

## 빌드·실행

```
npm install
# .env: ANTHROPIC_API_KEY=sk-...   CLAUDE_MODEL=claude-sonnet-4-6
npm run build      # vite build → dist/
npm run server     # tsx server/index.ts (정적 + /api)
# 또는 개발: vite dev + tsx watch server
```

Replit: server/index.ts가 dist를 정적 서빙하므로 단일 프로세스로 배포. ANTHROPIC_API_KEY는 Replit Secrets에. 2시간 데모면 STAGE 1·4·5 우선(실제 LLM + preset + 패널), 웜/그래프는 seca-demo-preset.html을 iframe/포팅으로 재사용해 시간 절약.
```
