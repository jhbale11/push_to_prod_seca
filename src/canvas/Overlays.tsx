import { useStore, selCtx } from "../store";
import {
  myWorkSet,
  workVisible,
  visibleEntityIds,
  trackColor,
  canSee,
} from "../selectors";
import type { FocusMode, ViewMode } from "../../shared/types";

const FOCUS_OPTS: { f: FocusMode; label: string }[] = [
  { f: "all", label: "전체" },
  { f: "mine", label: "내 업무" },
  { f: "focus", label: "집중" },
];
const VIEW_OPTS: { v: ViewMode; label: string }[] = [
  { v: "worm", label: "웜" },
  { v: "front", label: "정면" },
  { v: "top", label: "위" },
  { v: "graph", label: "관계" },
];

export function FocusBar() {
  const focusMode = useStore((s) => s.focusMode);
  const view = useStore((s) => s.view);
  const setFocusMode = useStore((s) => s.setFocusMode);
  const setView = useStore((s) => s.setView);
  return (
    <div className="focusbar">
      <div className="grp">
        {FOCUS_OPTS.map((o) => (
          <button
            key={o.f}
            className={focusMode === o.f ? "on" : ""}
            onClick={() => setFocusMode(o.f)}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="viewmini">
        {VIEW_OPTS.map((o) => (
          <button
            key={o.v}
            className={view === o.v ? "on" : ""}
            onClick={() => setView(o.v)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FocusCard() {
  const focusMode = useStore((s) => s.focusMode);
  const claims = useStore((s) => s.claims);
  const curUserId = useStore((s) => s.curUserId);
  const s = useStore.getState();
  if (focusMode === "all") return null;
  const sel = selCtx(s);
  const { mine } = myWorkSet(sel);
  const items = [...mine]
    .filter((id) => workVisible(sel, id))
    .map((wid) => {
      const mx = Math.max(
        0,
        ...claims.filter((c) => c.entityId === wid && canSee(sel, c)).map((c) => c.importance),
      );
      const blk = claims.some(
        (c) => c.entityId === wid && c.attr === "블로커" && canSee(sel, c),
      );
      return { wid, imp: mx, blk };
    })
    .sort((a, b) => b.imp - a.imp);
  const user = sel.usersById[curUserId];
  return (
    <div className="focuscard show">
      <div className="fc-title">
        {user.name}님의 {focusMode === "focus" ? "집중 업무" : "담당 업무"}
        <span className="meta" style={{ marginLeft: "auto" }}>
          {items.length}
        </span>
      </div>
      {items.slice(0, 6).map((it) => {
        const w = sel.entitiesById[it.wid];
        return (
          <div
            key={it.wid}
            className="fc-item"
            onClick={() => {
              s.setFocusId(it.wid);
              s.setPanel({ kind: "entity", entityId: it.wid });
            }}
          >
            <span className="fc-dot" style={{ background: trackColor(sel, w.track) }} />
            {w.name}
            {it.blk ? (
              <span className="fc-imp">블로커</span>
            ) : it.imp >= 0.8 ? (
              <span className="fc-imp">중요</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function PermBar() {
  const curUserId = useStore((s) => s.curUserId);
  const claims = useStore((s) => s.claims);
  const s = useStore.getState();
  const sel = selCtx(s);
  const user = sel.usersById[curUserId];
  const lv = user.level;
  const scope =
    lv >= 3
      ? "전사 + 재무 데이터 전부"
      : lv >= 2
        ? "전사 업무 + 일부 데이터"
        : "내 업무 + 공개 정보";
  const { mine } = myWorkSet(sel);
  const visN = visibleEntityIds(sel).length;
  const total = Object.keys(sel.entitiesById).filter(
    (id) => sel.entitiesById[id].etype !== "account",
  ).length;
  return (
    <div className="permbar">
      <b>
        {user.name} · {user.title}
      </b>
      <div className="pv">권한: {scope}</div>
      <div className="pv">
        내 관심 {mine.size} · 보이는 업무 {visN}/{total}
      </div>
    </div>
  );
}

export function Legend() {
  const view = useStore((s) => s.view);
  if (view === "graph") {
    return (
      <div className="legend">
        <div style={{ fontWeight: 600, color: "var(--text)", marginBottom: 5 }}>
          관계 그래프
        </div>
        <div className="row">
          <span
            style={{
              display: "inline-block",
              width: 14,
              height: 14,
              borderRadius: "50%",
              border: "2px solid var(--text2)",
            }}
          />
          업무 (링=진행률)
        </div>
        <div className="row">
          <span
            className="sw"
            style={{ background: "#d9700b", width: 8, height: 8, borderRadius: "50%" }}
          />
          주황 점=블로커
        </div>
        <hr />
        <div style={{ color: "var(--text3)" }}>선=업무 간 의존 · 클릭 시 사슬 강조</div>
      </div>
    );
  }
  return (
    <div className="legend">
      <div style={{ fontWeight: 600, color: "var(--text)", marginBottom: 5 }}>
        {view === "front"
          ? "정면 · 시간×중요도"
          : view === "top"
            ? "위 · 시간×트랙"
            : "웜 = 업무 한 마리"}
      </div>
      <div className="row">
        <span
          className="sw"
          style={{
            background:
              "linear-gradient(90deg,#cfcdc6 0,#cfcdc6 48%,#6a5cf0 48%,#6a5cf0 54%,#eef 54%)",
          }}
        />
        X=시간 · 보라선=지금
      </div>
      <div className="row">
        <span style={{ color: "var(--text2)" }}>◀ 과거·완료</span>
        <span style={{ marginLeft: "auto", color: "var(--info)" }}>예정·미래 ▶</span>
      </div>
      <div className="row">
        <span
          className="sw"
          style={{
            background:
              "linear-gradient(90deg,hsl(222,50%,56%),hsl(270,62%,55%),hsl(30,62%,55%))",
          }}
        />
        색=진행 단계 · 굵기=중요도
      </div>
      <hr />
      <div style={{ color: "var(--text3)" }}>Z축=업무 유형 레인 · 흐림=관심 밖</div>
    </div>
  );
}
