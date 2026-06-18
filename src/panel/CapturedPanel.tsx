import { useStore, selCtx } from "../store";

export function CapturedPanel() {
  const panel = useStore((s) => s.panel);
  if (panel.kind !== "captured") return null;
  const s = useStore.getState();
  const sel = selCtx(s);
  const w = sel.entitiesById[panel.entityId];
  const pend = panel.created.filter((c) => c.status === "pending").length;

  return (
    <>
      <div className="card soft" style={{ fontSize: 13, lineHeight: 1.6 }}>
        {panel.isNew && <b>새 업무 </b>}
        {w?.name}에 클레임 <b>{panel.created.length}건</b>을 기록했습니다.
        {pend > 0 && ` ${pend}건은 승인 후 윗선에게 공개됩니다.`}
      </div>
      <p className="section-label" style={{ marginTop: 12 }}>
        추출된 클레임
      </p>
      {panel.created.map((c) => (
        <div className="ec" key={c.id}>
          <span className={`badge ${c.status === "pending" ? "b-pending" : "b-info"}`}>
            {c.status === "pending" ? "승인대기" : "커밋"}
          </span>
          <b>{c.attr}</b> {c.val}
          <span className="meta" style={{ marginLeft: "auto" }}>
            vis {c.vis}
          </span>
        </div>
      ))}
      <div className="actions">
        <button
          className="btn-s btn-ghost"
          onClick={() => s.navigateTo({ kind: "entity", entityId: panel.entityId })}
        >
          {w?.name} 전체 보기
        </button>
      </div>
    </>
  );
}
