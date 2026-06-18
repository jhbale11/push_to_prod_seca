import { useStore, selCtx } from "../store";
import { DocPreview } from "./DocPreview";

const LABELS_DEFAULT = ["권한 확인", "관련 클레임 선별", "Claude 호출", "응답 생성"];
const LABELS_CAPTURE = ["원문 분석", "클레임 추출", "Claude 호출", "온톨로지 기록"];
const ORDER = ["permission", "select", "calling", "done"];
const NUMS = ["1", "2", "3", "✓"];

export function LLMPhases() {
  const panel = useStore((s) => s.panel);
  if (panel.kind !== "phases") return null;
  const s = useStore.getState();
  const sel = selCtx(s);
  const user = sel.usersById[s.curUserId];
  const cur = ORDER.indexOf(panel.phase);
  const capture = panel.mode === "capture";
  const labels = capture ? LABELS_CAPTURE : LABELS_DEFAULT;

  return (
    <>
      <div className="src-quote" style={{ background: "var(--accent-soft)", color: "var(--text)" }}>
        "{panel.query}"<span className="live-badge">⚡ {capture ? "기록" : "LLM"}</span>
      </div>
      <div className="llm-phases">
        {ORDER.map((ph, i) => {
          const idx = i;
          const active = panel.phase === ph && ph !== "done";
          const done = idx < cur || panel.phase === "done";
          let meta: React.ReactNode = null;
          if (ph === "permission" && (done || active))
            meta = capture
              ? "원문에서 사실 단위 추출"
              : `${user.name}(${user.title})이 볼 수 있는 클레임 ${panel.visibleCount ?? "…"}건`;
          if (ph === "select" && (done || active))
            meta =
              panel.pickedCount != null
                ? capture
                  ? `${panel.pickedCount}건 추출`
                  : `관련 ${panel.pickedCount}건 선별`
                : capture
                  ? "분해 중…"
                  : "추리는 중…";
          if (ph === "calling" && active) meta = <span className="spin" />;
          return (
            <div key={ph} className={`llm-phase${active ? " active" : ""}${done ? " done" : ""}`}>
              <span className="ph-ic">{NUMS[i]}</span>
              <span className="ph-n">{labels[i]}</span>
              <span className="ph-meta">{meta}</span>
            </div>
          );
        })}
      </div>
      {capture && panel.docText && (
        <>
          <p className="section-label">기록할 원문</p>
          <DocPreview name={panel.docName ?? "원문"} text={panel.docText} />
        </>
      )}
    </>
  );
}
