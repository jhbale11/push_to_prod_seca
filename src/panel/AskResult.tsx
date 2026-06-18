import { useState } from "react";
import { useStore, selCtx } from "../store";
import { entityName, levelOf } from "../selectors";
import { fmtTime } from "../format";

export function AskResult() {
  const panel = useStore((s) => s.panel);
  const claims = useStore((s) => s.claims);
  const [showCtx, setShowCtx] = useState(false);
  if (panel.kind !== "ask") return null;
  const s = useStore.getState();
  const sel = selCtx(s);
  const byId = new Map(claims.map((c) => [c.id, c]));
  const used = panel.usedClaimIds.map((id) => byId.get(id)).filter(Boolean) as any[];
  const lv = levelOf(s.curUserId);

  return (
    <>
      <div className="src-quote" style={{ background: "var(--accent-soft)", color: "var(--text)" }}>
        "{panel.query}"
        <span className="live-badge">⚡ {panel.fallback ? "폴백" : "Claude"} 응답</span>
      </div>
      <p className="report-meta">
        클레임 {panel.usedClaimIds.length}건 기반 · {sel.usersById[s.curUserId].name} 권한 ·{" "}
        {fmtTime(Date.now())}
        {panel.model ? ` · ${panel.model}` : ""}
      </p>
      <div className="card soft" style={{ fontSize: 13, lineHeight: 1.75 }}>
        {panel.result.summary}
      </div>
      {panel.result.points.length > 0 && <p className="section-label" style={{ marginTop: 14 }}>근거</p>}
      {panel.result.points.map((pt, i) => {
        const cid = pt.claimIds[0];
        const c = cid != null ? byId.get(cid) : undefined;
        const wid = c?.entityId;
        return (
          <div className="attr-row" key={i}>
            <span style={{ flex: 1 }}>{pt.text}</span>
            {wid && (
              <span
                className="cite"
                title="출처 업무로 이동 (돌아올 수 있어요)"
                onClick={() => {
                  s.setFocusId(wid);
                  s.navigateTo({ kind: "entity", entityId: wid });
                }}
              >
                출처
              </span>
            )}
          </div>
        );
      })}
      <div className="ctx-toggle" onClick={() => setShowCtx(!showCtx)}>
        {showCtx ? "▾" : "▸"} Claude에 보낸 클레임 {panel.usedClaimIds.length}건 보기
      </div>
      {showCtx && (
        <div className="ctx-list">
          {used.map((c) => (
            <div className="ctx-c" key={c.id}>
              <b>[c-{c.id}]</b> {entityName(sel, c.entityId)} · {c.attr} {c.val}{" "}
              <span style={{ color: "var(--text3)" }}>vis{c.vis}</span>
            </div>
          ))}
          <div className="ctx-note">
            ↳ 권한 밖 클레임은 애초에 컨텍스트에 없습니다 (재무 지표는{" "}
            {lv >= 3 ? "포함됨" : "제외됨"})
          </div>
        </div>
      )}
    </>
  );
}
