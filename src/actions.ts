import { useStore, selCtx } from "./store";
import { entityName } from "./selectors";
import { askAgent } from "./agents/askAgent";
import { reportAgent } from "./agents/reportAgent";
import { captureAgent } from "./agents/captureAgent";
import { viewAgent } from "./agents/viewAgent";
import { downloadCsv, downloadPdf, downloadPpt } from "./export/files";
import type { Preset } from "./presets";
import type {
  Claim,
  CaptureResult,
  CsvSpec,
  ExtractFormat,
  PdfSpec,
  PptSpec,
  ViewCommand,
} from "../shared/types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let toastTimer: any = null;
export function toast(html: string) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.innerHTML = html;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

// ───────── 질문 / 추출 (phases 표시 + 실제 에이전트 호출) ─────────
async function runAskOrExtract(
  query: string,
  mode: "ask" | "extract",
  format: ExtractFormat | undefined,
  preset?: Preset,
) {
  const s = useStore.getState();
  const sel = selCtx(s);

  s.setPanel({ kind: "phases", query, mode, preset, phase: "permission" });
  await sleep(420);
  s.setPanel({ kind: "phases", query, mode, preset, phase: "select" });
  await sleep(360);
  s.setPanel({ kind: "phases", query, mode, preset, phase: "calling" });

  if (mode === "extract") {
    const { result, meta } = await reportAgent(sel, query, format ?? "pdf");
    s.setPanel({
      kind: "phases",
      query,
      mode,
      preset,
      phase: "done",
      visibleCount: meta.visibleCount,
      pickedCount: meta.usedClaimIds.length,
    });
    await sleep(220);
    s.setPanel({
      kind: "extract",
      query,
      result,
      usedClaimIds: meta.usedClaimIds,
      visibleCount: meta.visibleCount,
      fallback: meta.fallback,
      model: meta.model,
    });
    if (meta.fallback) toast("<b>폴백 응답</b> · Claude 키 미설정 또는 호출 실패");
    return;
  }

  const { result, meta } = await askAgent(sel, query);
  s.setPanel({
    kind: "phases",
    query,
    mode,
    preset,
    phase: "done",
    visibleCount: meta.visibleCount,
    pickedCount: meta.usedClaimIds.length,
  });
  await sleep(220);
  s.setPanel({
    kind: "ask",
    query,
    result,
    usedClaimIds: meta.usedClaimIds,
    visibleCount: meta.visibleCount,
    fallback: meta.fallback,
    model: meta.model,
  });
  if (meta.fallback) toast("<b>폴백 응답</b> · Claude 키 미설정 또는 호출 실패");
}

export async function extractAs(query: string, fmt: ExtractFormat) {
  return runAskOrExtract(query, "extract", fmt);
}

export async function runPreset(p: Preset) {
  const s = useStore.getState();
  if (p.mode === "capture" && p.doc) return runCapturePreset(p);
  if (p.mode === "view") return runView(p.query);
  if (p.focus) s.setFocusId(p.focus);
  await runAskOrExtract(p.query, p.mode === "extract" ? "extract" : "ask", p.format, p);
}

// 원문 문서(public/)를 불러와 기록 체험을 실행
async function runCapturePreset(p: Preset) {
  const s = useStore.getState();
  s.setChatMode("capture");
  let text = "";
  try {
    text = await fetch("/" + p.doc).then((r) => r.text());
  } catch {
    text = "";
  }
  await runCapture(text, [{ kind: p.attachKind ?? "DOC", name: p.doc! }], p.chip);
}

export async function runChat(query: string) {
  const s = useStore.getState();
  const mode = s.chatMode;
  if (mode === "ask") return runAskOrExtract(query, "ask", undefined);
  if (mode === "extract") return runAskOrExtract(query, "extract", s.extractFmt);
  if (mode === "view") return runView(query);
  if (mode === "capture") return runCapture(query, []);
}

// ───────── 뷰 조절 에이전트 ─────────
export async function runView(query: string) {
  const s = useStore.getState();
  const sel = selCtx(s);
  const { result } = await viewAgent(sel, query);
  applyViewCommand(result);
}

function applyViewCommand(cmd: ViewCommand) {
  const s = useStore.getState();
  if (cmd.view) s.setView(cmd.view);
  if (cmd.focusMode) s.setFocusMode(cmd.focusMode);
  if (cmd.focusEntityId) s.setFocusId(cmd.focusEntityId);
  s.setPanel({ kind: "view", applied: cmd.explanation });
}

// ───────── 지식 입력 에이전트 ─────────
export interface Attachment {
  kind: string;
  name: string;
}

export async function runCapture(text: string, atts: Attachment[], label?: string) {
  const s = useStore.getState();
  const sel = selCtx(s);
  const memo = (text || "").trim();
  if (!memo && !atts.length) return;
  const srcLabel = atts.length ? atts.map((a) => a.name).join(", ") : memo.slice(0, 40);
  const title = label || (atts.length ? atts[0].name : memo.slice(0, 18) || "메모");
  // 원문 미리보기 (파일 첨부/프리셋이면 파일명 + 내용)
  const docName = atts.length ? atts[0].name : undefined;
  const docText = atts.length ? memo : undefined;
  const ph = (phase: "permission" | "select" | "calling" | "done", pickedCount?: number) =>
    s.setPanel({ kind: "phases", query: title, mode: "capture", phase, pickedCount, docName, docText });

  // 기록 단계 표시 (원문 분석 → 추출 → 호출 → 기록), 원문은 옆에 미리보기로 노출
  ph("permission");
  await sleep(380);
  ph("select");
  await sleep(320);
  ph("calling");

  const { result } = await captureAgent(sel, memo || "(" + srcLabel + ")");
  const totalClaims = result.targets.reduce((a, t) => a + t.claims.length, 0);
  ph("done", totalClaims);
  await sleep(220);
  applyCapture(result, srcLabel, docName, docText);
}

function applyCapture(
  result: CaptureResult,
  srcLabel: string,
  docName?: string,
  docText?: string,
) {
  const created: Claim[] = [];
  const entitySet = new Set<string>();
  let primary: string | null = null;

  for (const t of result.targets) {
    if (!t.claims.length) continue;
    let st = useStore.getState();
    let entityId = t.entityId && st.entitiesById[t.entityId] ? t.entityId : null;
    if (!entityId) {
      const id = "w" + st.cidCounter;
      st.createEntity({
        id,
        name: t.newEntityName || "새 업무",
        etype: (t.newEntityType as any) || "project",
        track:
          (t.newEntityTrack as any) ||
          (st.usersById[st.curUserId].tracks?.[0] as any) ||
          "platform",
        ownerId: st.curUserId,
      });
      st.addRelation({ fromId: st.curUserId, toId: id, label: "담당" });
      entityId = id;
    }
    primary = primary || entityId;
    entitySet.add(entityId);
    for (const c of t.claims) {
      st = useStore.getState();
      created.push(
        st.addClaim({
          entityId,
          attr: c.attr,
          val: c.val,
          oldVal: c.oldVal,
          vis: c.vis,
          importance: c.importance,
          sourceText: c.src || srcLabel,
        }),
      );
    }
  }

  const s = useStore.getState();
  if (primary) s.setFocusId(primary);
  s.setPanel({
    kind: "captured",
    created,
    note: result.note,
    entityIds: [...entitySet],
    primaryId: primary || "",
    docName,
    docText,
  });
  const pend = created.filter((c) => c.status === "pending").length;
  toast(
    `<b>기록됨</b> · ${entitySet.size}개 업무 · ${created.length}건` +
      (pend ? ` · ${pend}건 승인 대기` : ""),
  );
}

// ───────── 파일 추출 ─────────
export function doExport(format: ExtractFormat, spec: PdfSpec | CsvSpec | PptSpec) {
  const sel = selCtx(useStore.getState());
  if (format === "csv") {
    downloadCsv(spec as CsvSpec);
    toast("<b>CSV 다운로드</b>");
  } else if (format === "pdf") {
    downloadPdf(spec as PdfSpec, (id) => entityName(sel, id));
    toast("<b>PDF 인쇄 창</b> · 'PDF로 저장' 선택");
  } else {
    downloadPpt(spec as PptSpec);
    toast("<b>PPTX 다운로드</b>");
  }
}
