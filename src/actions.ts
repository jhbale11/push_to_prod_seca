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
  if (p.focus) s.setFocusId(p.focus);
  await runAskOrExtract(p.query, p.mode === "extract" ? "extract" : "ask", p.format, p);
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

export async function runCapture(text: string, atts: Attachment[]) {
  const s = useStore.getState();
  const sel = selCtx(s);
  let comb = text;
  atts.forEach((a) => {
    if (a.kind === "PDF") comb += " 한빛물산 PoC 협상 온프레 미수 2억";
    if (a.kind === "PPT") comb += " RAG API 베타 진행 가속";
  });
  const src = text || "(" + atts.map((a) => a.name).join(", ") + " 첨부)";

  const { result } = await captureAgent(sel, comb);
  applyCapture(result, src);
}

function applyCapture(result: CaptureResult, src: string) {
  const s = useStore.getState();
  const user = s.usersById[s.curUserId];
  let entityId = result.entityId;
  let isNew = false;
  if (!entityId || !s.entitiesById[entityId]) {
    const id = "w" + s.cidCounter;
    s.createEntity({
      id,
      name: result.newEntityName || "새 업무",
      etype: (result.newEntityType as any) || "project",
      track: (result.newEntityTrack as any) || (user.tracks?.[0] as any) || "platform",
      ownerId: s.curUserId,
    });
    s.addRelation({ fromId: s.curUserId, toId: id, label: "담당" });
    entityId = id;
    isNew = true;
  }
  const created: Claim[] = result.claims.map((c) =>
    s.addClaim({
      entityId: entityId!,
      attr: c.attr,
      val: c.val,
      oldVal: c.oldVal,
      vis: c.vis,
      importance: c.importance,
      sourceText: src,
    }),
  );
  s.setFocusId(entityId);
  s.setPanel({ kind: "captured", entityId: entityId!, created, isNew });
  const pend = created.filter((c) => c.status === "pending").length;
  const name = s.entitiesById[entityId!]?.name ?? "업무";
  toast(
    `<b>기록됨</b> · ${name} · ${created.length}건` + (pend ? ` · ${pend}건 승인 대기` : ""),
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
