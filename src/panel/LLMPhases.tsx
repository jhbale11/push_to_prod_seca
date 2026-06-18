import { useStore, selCtx } from "../store";

const STEPS: { ph: string; n: string; label: string }[] = [
  { ph: "permission", n: "1", label: "권한 확인" },
  { ph: "select", n: "2", label: "관련 클레임 선별" },
  { ph: "calling", n: "3", label: "Claude 호출" },
  { ph: "done", n: "✓", label: "응답 생성" },
];
const ORDER = ["permission", "select", "calling", "done"];

export function LLMPhases() {
  const panel = useStore((s) => s.panel);
  if (panel.kind !== "phases") return null;
  const s = useStore.getState();
  const sel = selCtx(s);
  const user = sel.usersById[s.curUserId];
  const cur = ORDER.indexOf(panel.phase);

  return (
    <>
      <div className="src-quote" style={{ background: "var(--accent-soft)", color: "var(--text)" }}>
        "{panel.query}"<span className="live-badge">⚡ LLM</span>
      </div>
      <div className="llm-phases">
        {STEPS.map((step, i) => {
          const idx = ORDER.indexOf(step.ph);
          const active = panel.phase === step.ph && step.ph !== "done";
          const done = idx < cur || panel.phase === "done";
          let meta: React.ReactNode = null;
          if (step.ph === "permission" && (done || active))
            meta = `${user.name}(${user.title})이 볼 수 있는 클레임 ${panel.visibleCount ?? "…"}건`;
          if (step.ph === "select" && (done || active))
            meta = panel.pickedCount != null ? `관련 ${panel.pickedCount}건 선별` : "추리는 중…";
          if (step.ph === "calling" && active) meta = <span className="spin" />;
          return (
            <div
              key={step.ph}
              className={`llm-phase${active ? " active" : ""}${done ? " done" : ""}`}
            >
              <span className="ph-ic">{step.n}</span>
              <span className="ph-n">{step.label}</span>
              <span className="ph-meta">{meta}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
