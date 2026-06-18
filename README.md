# SECA 워크 보드 — 조직 온톨로지 보드

> **보고서를 쓰지 않는 회사.** 한 번 기록하면(append-only 클레임), 권한에 맞게, 원하는 양식으로 꺼내 쓰는 조직 온톨로지 보드.
> React(Vite) + TypeScript **단일 프론트엔드**. 서버 없이 브라우저에서 Claude API(`claude-opus-4-8`)를 직접 호출한다.

🔗 **배포 (라이브 데모):** https://pushtoprodseca.replit.app

## 아키텍처 (서버 없음)

```
브라우저(React/TS)
  ├─ 권한 필터 + 데이터 선별   src/llm/retrieve.ts (canSee, pickClaims) — 결정적
  ├─ 4개 에이전트              src/agents/*  (각자 system 프롬프트 + tool 스키마)
  │     └─ @anthropic-ai/sdk (dangerouslyAllowBrowser:true) 로 Claude 직접 호출
  └─ 결과 렌더 / 파일 추출      src/panel/*, src/export/files.ts
```

- LLM은 **tool use(structured output)** 로 호출 — `tool_choice`로 JSON 구조를 강제하고 응답의 `claim_ids`를 검증(환각 차단).
- 권한(`shared/permissions.ts` `canSee`)이 **LLM에 넣을 클레임 자체를 거른다** — 재무 지표(metric, vis3)는 대표·재무만.
- 키가 없거나 호출 실패/타임아웃이면 **결정적 폴백**으로 안전하게 동작(출처 칩 동일).

## 4개 에이전트

| 에이전트 | 파일 | 입력 → 출력 |
|---|---|---|
| **지식 입력** | `agents/captureAgent.ts` | 자유 메모/첨부 → 기존 엔티티 매칭 또는 신규 + 구조화된 클레임들(attr/val/vis/importance) → append-only INSERT |
| **질문 답변** | `agents/askAgent.ts` | 질의 → summary + 근거 points(각 출처 claim_ids) |
| **보고서 추출** | `agents/reportAgent.ts` | 질의 + 양식(PDF/CSV/PPT) → 양식별 구조 spec → 미리보기 + **실제 파일 다운로드** |
| **뷰 조절** | `agents/viewAgent.ts` | 자연어 → `{view, focusMode, focusEntityId}` 명령 → 보드 카메라/필터 적용 |

각 에이전트는 고유 system 프롬프트와 tool 스키마를 가지며, 키가 없으면 규칙 기반 폴백을 사용한다.

## 보고서 추출 (미리보기 + 실제 파일)

| 양식 | 미리보기 | 추출 |
|---|---|---|
| PDF | 문서 레이아웃(제목/섹션/요약/불릿) | 인쇄 창 → "PDF로 저장" (한글 시스템 폰트) |
| CSV | 스프레드시트(행번호·열머리) | BOM 포함 `.csv` 다운로드 (Excel 한글 OK) |
| PPT | 16:9 슬라이드 썸네일 | `pptxgenjs`로 실제 `.pptx` 다운로드 |

우측 패널에서 양식 탭을 누르면 즉시 해당 양식으로 재생성되어 **미리보기가 온전히** 바뀐다.

## 실행

`.env` (이미 존재):
```
CLAUDE_API_KEY=sk-ant-...
# 선택: VITE_CLAUDE_MODEL=claude-opus-4-8
```
> Vite `envPrefix`에 `CLAUDE_`를 추가해 `import.meta.env.CLAUDE_API_KEY`로 노출한다.
> ⚠️ 브라우저 직접 호출이므로 빌드 산출물에 키가 포함된다(데모/내부용). 공개 배포 시에는 서버 프록시 또는 단기 토큰을 권장.

```bash
npm install
npm run dev        # http://localhost:5173
# 프로덕션
npm run build && npm run preview
```

## 구현된 4영역 (목업 동등)

- **웜 뷰** — `src/canvas/render.ts` + `controller.ts`. 웜 1마리=업무 1개, 길이=진행, 높이=중요도, Z=트랙. catmull-rom 보간, 진행 색(파랑→주황), ◆블로커, 협업 커넥터/의존 사슬 강조.
- **그래프 뷰** — force-directed, 진행률 링, 드래그/패닝/휠줌.
- **서브 뷰** — 정면(진행×중요도)/위(진행×트랙) 카메라 프리셋 + 축 라벨.
- **채팅 UI** — 모드 탭(질문/기록/추출/뷰) + preset 칩 + LLM 단계 표시 + 우측 통합 패널(출처 칩, 컨텍스트 미리보기, append-only 갱신).

## 데모 시나리오 (preset 4종)

1. **투자자 업데이트 정리** (추출/PPT) — 권한별 재무 포함/제외. 상단 역할 전환으로 확인.
2. **지금 위험한 것** (질문) — 블로커·리스크를 중요도순, 출처와 함께.
3. **한빛물산은 어떻게 돼가** (질문) — 3억→2억 변화와 ARR·투자자업데이트 파급.
4. **숫자가 안 맞는 곳** (질문) — 신규계약 3건 vs 매출인식 2건, 체결확률 50%/70% 충돌.

## 구조

```
shared/      types.ts · model.ts(buildModel) · permissions.ts(canSee)
src/
  seed.ts · store.ts(zustand) · selectors.ts · actions.ts(에이전트 오케스트레이션)
  llm/       client.ts(브라우저 Anthropic) · retrieve.ts(권한필터·선별·직렬화)
  agents/    askAgent · captureAgent · reportAgent · viewAgent · fallbacks
  export/    files.ts (CSV/PDF/PPTX 생성)
  canvas/    render · camera · controller · CanvasView · Overlays
  chat/      ChatDock
  panel/     SidePanel · LLMPhases · AskResult · ExtractPreview · EntityPanel · ...
```
