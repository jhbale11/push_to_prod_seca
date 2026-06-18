# SECA 프론트엔드 구성안 — preset query로 LLM 동작 드러내기 (TypeScript)

> 목표: 2시간 데모에서 "LLM이 실제로 우리 데이터에 붙어 동작한다"를 안전하게 보여준다. 전부 LLM에 맡기면 데모가 깨질 위험이 크다. 그래서 **시나리오를 preset query로 고정**하고, 그 경로에서만 실제 Claude API를 태운다. preset은 데모가 절대 안 깨지게 하고, 실제 호출은 진짜 붙어 있음을 증명한다.

## 1. 핵심 설계 — preset과 실제 호출의 역할 분리

```
사용자 → [preset 칩 클릭] 또는 [자유 입력]
            │                      │
   고정된 query 문자열         그대로 query
            └──────────┬───────────┘
                       ▼
        ① 로컬에서 데이터 선별 (pickClaims, 결정적·항상 동작)
                       ▼
        ② 선별된 클레임을 컨텍스트로 실제 Claude API 호출
                       ▼
        ③ 구조화 응답(JSON) → 우측 패널 렌더 (출처 칩 포함)
```

핵심은 **① 데이터 선별은 로컬 결정적 로직, ② 응답 생성만 실제 LLM**이라는 분리다. 어떤 클레임을 LLM에 넣을지는 우리가 통제(시나리오 보장)하고, 그걸 어떻게 말로 엮을지는 LLM이 한다. 이러면 데모가 시나리오를 벗어나지 않으면서도 LLM이 진짜 동작한다.

**API 키는 서버 경유.** 프론트에서 `fetch('/api/llm')` → 얇은 서버가 Claude 호출. 키를 클라에 절대 노출하지 않는다. Replit이면 작은 Express 핸들러 하나면 충분.

## 2. preset query 정의 (시나리오 = 펀치라인에 매핑)

각 preset이 하나의 펀치라인을 드러낸다. P3(일정)은 데이터가 빈약해 제외.

```typescript
// presets.ts
import type { ExtractFormat } from "./types";

export interface Preset {
  id: string;
  chip: string;              // 칩에 보일 라벨
  query: string;             // LLM에 갈 실제 질의
  mode: "ask" | "extract";
  format?: ExtractFormat;    // extract일 때만
  focusEntity?: string;      // 클릭 시 웜에서 강조할 엔티티
  punchline: "A" | "B" | "C" | "D";
  note: string;              // 발표자용: 이 칩이 무엇을 증명하나
}

export const PRESETS: Preset[] = [
  {
    id: "investor",
    chip: "📈 투자자 업데이트 정리",
    query: "이번 달 투자자 업데이트용으로 핵심 지표와 계약 현황을 정리해줘",
    mode: "extract", format: "ppt",
    punchline: "B",
    note: "권한별로 재무 지표가 포함/제외됨을 보여준다. 대표↔직원 전환과 함께.",
  },
  {
    id: "risk",
    chip: "⚠️ 지금 위험한 것",
    query: "지금 진행을 막고 있는 블로커와 리스크를 중요도순으로 정리해줘",
    mode: "ask",
    punchline: "C",
    note: "한빛 온프레 요구·RAG 정확도·추론비용 등 블로커가 출처와 함께 뜬다.",
  },
  {
    id: "hanbit",
    chip: "🔍 한빛물산은 어떻게 돼가",
    query: "한빛물산 AI도입 계약의 현재 상황과 회사에 미치는 영향을 설명해줘",
    mode: "ask",
    focusEntity: "d_hanbit",
    punchline: "C",
    note: "3억→2억 변화와 ARR·투자자업데이트 파급. 웜 의존 사슬과 함께.",
  },
  {
    id: "mismatch",
    chip: "🧩 숫자가 안 맞는 곳",
    query: "영업과 재무의 숫자가 어긋나는 부분이 있으면 찾아서 설명해줘",
    mode: "ask",
    focusEntity: "cm_investor_update",
    punchline: "D",
    note: "신규 계약 3건 vs 매출 인식 2건, 체결확률 50%/70% 충돌을 LLM이 짚어낸다.",
  },
];
```

preset 칩은 채팅 독 위에 상주한다(상시 질의 = 보고는 상태). 클릭 시 query가 입력창에 채워지며 바로 실행되고, focusEntity가 있으면 웜에서 해당 노드로 카메라가 이동·강조된다.

> 펀치라인 A(반복 작성)는 preset query가 아니라 **클레임 클릭**으로 보여준다. 응답의 출처 칩이나 웜 마디에서 "신규 계약 3건" 클레임을 클릭하면 우측에 "이 숫자가 쓰인 곳 4군데"가 뜬다. LLM 응답과 별개의 온톨로지 기능이라 칩으로 분리한다.

## 3. 데이터 선별 — 로컬 결정적 로직 (pickClaims)

LLM에 넣을 클레임을 우리가 통제한다. 권한 필터(canSee) → 질의별 선별. 이게 시나리오를 보장한다.

```typescript
// retrieve.ts — 데모용 (DB 없이 인메모리 시드)
import type { Claim, User } from "./types";
import { CLAIMS, ENTITIES } from "./seed";   // seca-dataset.json 인라인

export function canSee(c: Claim, user: User): boolean {
  const e = ENTITIES[c.entityId];
  if (c.status !== "promoted")
    return user.level < 3 && (c.authorId === user.id || e.ownerId === user.id);
  if (user.level >= 3) return true;
  if (e.etype === "metric" && c.vis >= 3) return false;   // 재무 지표는 대표·재무만
  if (c.vis >= 3) return user.level >= 2;
  return true;
}

export function pickClaims(query: string, user: User): Claim[] {
  const vis = CLAIMS.filter(c => canSee(c, user) && c.status === "promoted");
  if (/투자자|지표|mrr|arr|런웨이/i.test(query))
    return vis.filter(c => ENTITIES[c.entityId].etype === "metric"
                        || (c.cited ?? []).includes("6월 투자자 업데이트"));
  if (/블로커|리스크|위험|막/.test(query))
    return vis.filter(c => c.attr === "블로커" || c.attr === "리스크" || c.imp >= 0.8);
  if (/한빛/.test(query))
    return vis.filter(c => c.entityId === "d_hanbit"
                        || related("d_hanbit").includes(c.entityId));   // 파급 사슬 포함
  if (/안 맞|어긋|불일치|모순/.test(query))
    return vis.filter(c => ["m_new_contracts","m_recognized_revenue","cm_investor_update","d_hanbit"].includes(c.entityId));
  // 자유 입력 폴백: 키워드 매칭
  const kw = query.split(/\s+/).filter(w => w.length > 1);
  return vis.filter(c => kw.some(w => c.val.includes(w) || c.attr.includes(w)
                                   || ENTITIES[c.entityId].name.includes(w)));
}
```

데모 규모(58 클레임)에서는 임베딩·벡터 검색 없이 키워드 선별로 충분하다. **실제 제품은 이 자리에 권한 우선 RAG가 들어간다**고 발표에서 설명한다(seca-backend-design.md 참조).

## 4. 실제 Claude API 호출 — 응답 생성만 위임

선별된 클레임을 컨텍스트로, structured output(tool use)으로 받는다. **클레임에 없는 사실은 만들지 말 것**을 강제하고, 모든 항목에 claim_id를 요구한다.

```typescript
// server/llm.ts — 서버에서만 (API 키 보호)
import Anthropic from "@anthropic-ai/sdk";
const anthropic = new Anthropic();   // ANTHROPIC_API_KEY 환경변수

const ASK_TOOL = {
  name: "answer",
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string", description: "질의에 대한 2-3문장 답변" },
      points: { type: "array", items: { type: "object", properties: {
        text: { type: "string" },
        claim_ids: { type: "array", items: { type: "number" } }
      }, required: ["text", "claim_ids"] } }
    }, required: ["summary", "points"]
  }
} as const;

export async function askLLM(query: string, claims: Claim[]) {
  const ctx = claims.map(c =>
    `[c-${c.id}] ${entityName(c.entityId)} · ${c.attr} ${c.oldVal ? c.oldVal+"→" : ""}${c.val} (${authorName(c.authorId)}, trust=${c.trust})`
  ).join("\n");
  const res = await anthropic.messages.create({
    model: "claude-sonnet-4-6",        // 최신 모델명은 배포 시점 확인
    max_tokens: 1024,
    tools: [ASK_TOOL],
    tool_choice: { type: "tool", name: "answer" },
    system: "주어진 클레임만 근거로 한국어로 답한다. 각 point에 사용한 claim_id를 반드시 넣는다. 클레임에 없는 사실·수치는 만들지 않는다. 충돌하는 클레임이 있으면 양쪽을 다 언급한다.",
    messages: [{ role: "user", content: `질의: ${query}\n\n클레임:\n${ctx}` }]
  });
  const out = toolInput(res, "answer");
  return validateCitations(out, claims);   // 허용 안 된 claim_id 제거 (환각 차단)
}
```

추출(extract)은 format별 스키마로 같은 패턴(seca-llm-rag 스킬의 FORMAT_SCHEMA). 응답 spec → 프론트가 양식 프리뷰로 렌더.

**얇은 서버 핸들러** (Replit Express):

```typescript
// server/index.ts
app.post("/api/llm", async (req, res) => {
  const { query, mode, format, userId } = req.body;
  const user = USERS[userId];
  const claims = pickClaims(query, user);          // ③ 권한+선별 (서버에서)
  const result = mode === "extract"
    ? await composeFormat(query, claims, format)
    : await askLLM(query, claims);
  res.json({ result, usedClaims: claims.map(c => c.id) });  // 디버그/출처용
});
```

## 5. LLM이 "붙어 동작함"을 화면에 드러내기 (핵심 UX)

데모에서 가장 중요한 건 **LLM 호출이 일어나는 과정이 보이는 것**이다. 결과만 툭 나오면 "미리 적어둔 거 아냐?"로 의심받는다. 다음을 구현한다.

### 5-1. 호출 상태 단계 표시
preset 클릭 → 우측 패널에 단계가 순차 노출(각 0.4~0.8초, 실제 비동기와 동기화):

```
① 권한 확인 — 수진(ML리드)이 볼 수 있는 클레임 21건
② 관련 클레임 선별 — 6건 추렸습니다
③ Claude 호출 중…   (스피너)
④ 응답 (출처 6건 표시)
```

①②는 로컬이라 즉시, ③만 실제 지연이 있다. 이 단계가 "데이터를 추려서 LLM에 넣는다"는 구조를 그대로 보여준다.

```typescript
type LLMPhase = "permission" | "select" | "calling" | "done";
// 패널에서 phase별 메시지 + ③에서만 실제 await fetch('/api/llm')
```

### 5-2. 컨텍스트 미리보기 (선택, 강력)
③ 단계에서 "Claude에 보낸 클레임 보기" 토글 → 실제로 LLM에 들어간 클레임 목록을 보여준다. 권한 밖 데이터가 없다는 걸 눈으로 확인시킨다. "권한 밖은 애초에 컨텍스트에 없다"는 신뢰의 증거.

### 5-3. 출처 칩 (필수)
응답의 모든 point 끝에 `[출처]` 칩. 클릭 → 웜에서 해당 엔티티로 카메라 이동 + 우측에 원본 클레임. **LLM이 지어낸 게 아니라 우리 데이터에서 나왔다**를 증명.

### 5-4. 권한 대비 라이브
preset "투자자 업데이트"를 실행한 상태에서 역할을 대표→직원으로 바꾸고 **같은 칩 재실행** → 재무 클레임이 컨텍스트에서 빠지고(5-2에서 확인), 응답에서 사라진다. 같은 질의·다른 권한·다른 LLM 입력·다른 결과.

## 6. 컴포넌트 구성 (React + TS)

```
src/
  types.ts              공통 타입 (Claim, User, Preset, ExtractFormat ...)
  seed.ts               seca-dataset.json 인라인 + 인덱싱(ENTITIES, CLAIMS, USERS)
  retrieve.ts           canSee, pickClaims, related (로컬 결정적)
  api.ts                fetch('/api/llm') 래퍼
  presets.ts            PRESETS 정의
  WormCanvas.tsx        웜/그래프 뷰 (기존 canvas 로직 포팅) — frontend-worm 스킬
  ChatDock.tsx          모드 탭 + preset 칩 + 입력창
  SidePanel.tsx         단계 표시 + 답변/프리뷰 + 출처 칩 + 컨텍스트 미리보기
  RoleSelect.tsx        역할 전환 (권한 대비)
  App.tsx               레이아웃, 상태(user, focusId, view, focus, panel)
server/
  index.ts              Express, /api/llm
  llm.ts                askLLM, composeFormat (Claude 호출)
```

기존 `seca-worm-board.html`의 canvas 로직(웜 렌더·집중 필터·의존 사슬)을 `WormCanvas.tsx`로 포팅한다. 데모 시간이 빠듯하면 HTML 그대로 두고 LLM 호출부만 fetch로 바꿔도 된다(2시간 전략).

## 7. 타입 (서버·클라 공유)

```typescript
// types.ts
export interface Claim {
  id: number; entityId: string; attr: string; val: string; oldVal: string | null;
  vis: 1|2|3; authorId: string; sourceText: string; importance: number;
  trust: "auto"|"confirmed"|"conflict"; status: "pending"|"promoted"|"held";
  cited: string[]; createdAt: string;
}
export interface User { id: string; name: string; title: string; level: 1|2|3; }
export interface AskResult { summary: string; points: { text: string; claim_ids: number[] }[]; }
export type ExtractFormat = "report"|"table"|"ppt"|"dashboard";
```

## 8. 데모에서 절대 지킬 것

- preset 4종은 항상 동작한다(데이터 검증 완료: 투자자/위험/한빛/불일치).
- 자유 입력도 받되, 실패해도 preset으로 안전하게 시연.
- LLM 호출 단계(①②③④)를 보여줘 "붙어 있음"을 증명.
- 출처 칩은 모든 응답에 — 신뢰의 핵심.
- 권한 밖 데이터는 컨텍스트에 안 들어간다(5-2로 증명).
- API 키는 서버에만. 프론트 노출 금지.
- 모델명·preset 결과는 리허설에서 1회 확인(실제 API라 응답이 매번 미세하게 다름 — 펀치라인 문장이 안 나오면 system 프롬프트에 힌트 추가).

## 9. 실제 API라서 생기는 리스크와 대비

실제 Claude 호출은 응답이 매번 조금씩 다르고 지연·실패 가능성이 있다. 데모 안정성을 위해:

- **타임아웃 + 폴백**: 호출이 4초 넘으면 미리 캐시한 해당 preset의 모범 응답을 보여준다(같은 클레임 기반이라 출처 칩은 동일하게 동작). 발표 중 네트워크 사고 방지.
- **응답 캐시**: 리허설에서 나온 좋은 응답을 preset별로 캐시. 라이브는 실제 호출, 영상 녹화는 캐시로 안정적 테이크.
- **system 프롬프트 고정**: 펀치라인이 꼭 드러나야 하면 "충돌하는 수치가 있으면 반드시 양쪽을 짚어라" 같은 지시를 명시(시나리오 보장).

이 구성이면 "preset으로 시나리오는 보장하되, 실제 Claude가 우리 데이터에 붙어 권한에 맞게 답을 생성하는" 것이 데모에서 분명하게 드러난다.
