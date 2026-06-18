import { useStore, selCtx } from "../store";
import { trackColor, trackName } from "../selectors";
import { DocPreview } from "./DocPreview";

export function CapturedPanel() {
  const panel = useStore((s) => s.panel);
  if (panel.kind !== "captured") return null;
  const s = useStore.getState();
  const sel = selCtx(s);

  // 업무별 그룹
  const byEntity: Record<string, typeof panel.created> = {};
  panel.created.forEach((c) => (byEntity[c.entityId] ??= []).push(c));
  const pend = panel.created.filter((c) => c.status === "pending").length;

  return (
    <>
      <div className="card soft" style={{ fontSize: 13, lineHeight: 1.6 }}>
        {panel.note}
        <div style={{ marginTop: 6, color: "var(--text2)", fontSize: 12 }}>
          <b>{panel.entityIds.length}개 업무</b>에 <b>{panel.created.length}건</b> 기록
          {pend > 0 && ` · ${pend}건은 승인 후 윗선에 공개`}
        </div>
      </div>

      {panel.docText && (
        <DocPreview name={panel.docName ?? "원문"} text={panel.docText} collapsible />
      )}

      {Object.entries(byEntity).map(([eid, claims]) => {
        const e = sel.entitiesById[eid];
        return (
          <div key={eid} style={{ marginTop: 12 }}>
            <p
              className="section-label"
              style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}
              onClick={() => s.navigateTo({ kind: "entity", entityId: eid })}
            >
              <span
                className="track-dot"
                style={{ background: trackColor(sel, e?.track ?? "platform") }}
              />
              {e?.name ?? eid}
              <span className="meta" style={{ fontWeight: 400 }}>
                · {trackName(sel, e?.track ?? "")}
              </span>
            </p>
            {claims.map((c) => (
              <div className="ec" key={c.id}>
                <span className={`badge ${c.status === "pending" ? "b-pending" : "b-info"}`}>
                  {c.status === "pending" ? "승인대기" : "커밋"}
                </span>
                <b>{c.attr}</b> {c.oldVal ? c.oldVal + "→" : ""}
                {c.val}
                <span className="meta" style={{ marginLeft: "auto" }}>
                  vis {c.vis}
                </span>
              </div>
            ))}
          </div>
        );
      })}

      <div className="actions">
        {panel.primaryId && (
          <button
            className="btn-s btn-ghost"
            onClick={() => s.navigateTo({ kind: "entity", entityId: panel.primaryId })}
          >
            {sel.entitiesById[panel.primaryId]?.name ?? "업무"} 자세히
          </button>
        )}
      </div>
    </>
  );
}
