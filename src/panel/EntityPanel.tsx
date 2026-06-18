import { useState } from "react";
import { useStore, selCtx } from "../store";
import {
  curClaims,
  hiddenCount,
  myWorkSet,
  pname,
  trackColor,
  trackName,
  trackIcon,
  levelOf,
  canSee,
  type SelCtx,
} from "../selectors";
import { fmtDate } from "../format";
import { stageColor } from "../canvas/render";
import { toast } from "../actions";
import type { Claim, EntityType, Track, Vis } from "../../shared/types";

function trustBadge(t: string) {
  if (t === "confirmed") return <span className="badge b-ok">확인됨</span>;
  if (t === "conflict") return <span className="badge b-warn">충돌</span>;
  return <span className="badge b-auto">자동</span>;
}

function canEditWork(sel: SelCtx, entityId: string): boolean {
  const e = sel.entitiesById[entityId];
  if (!e) return false;
  if (sel.user.level >= 3) return true;
  if (e.ownerId === sel.user.id) return true;
  return myWorkSet(sel).mine.has(entityId);
}

export function EntityPanel({ entityId }: { entityId: string }) {
  // 편집이 즉시 반영되도록 관련 슬라이스를 모두 구독
  const claims = useStore((s) => s.claims);
  useStore((s) => s.entitiesById);
  useStore((s) => s.relations);
  const curUserId = useStore((s) => s.curUserId);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [metaEditing, setMetaEditing] = useState(false);

  const s = useStore.getState();
  const sel = selCtx(s);
  const w = sel.entitiesById[entityId];
  if (!w) return <div className="empty">업무를 찾을 수 없습니다</div>;

  const cur = curClaims(sel, entityId);
  const hist = claims
    .filter((c) => c.entityId === entityId && canSee(sel, c))
    .sort((a, b) => b.createdAt - a.createdAt);
  const hid = hiddenCount(sel, entityId);
  const mineNow = myWorkSet(sel).mine.has(entityId);
  const canEdit = canEditWork(sel, entityId);
  const rels = sel.relations
    .filter((r) => (r.fromId === entityId || r.toId === entityId) && r.label !== "담당")
    .map((r) => {
      const o = r.fromId === entityId ? r.toId : r.fromId;
      const ow = sel.entitiesById[o];
      const visible = claims.some((c) => c.entityId === o && canSee(sel, c));
      return ow && visible
        ? { label: r.label, w: ow, dir: r.fromId === entityId ? "→" : "←" }
        : null;
    })
    .filter(Boolean) as { label: string; w: any; dir: string }[];

  return (
    <>
      <div
        style={{
          fontSize: 12,
          color: "var(--text2)",
          marginBottom: 10,
          display: "flex",
          alignItems: "center",
          gap: 7,
          flexWrap: "wrap",
        }}
      >
        <span
          className="track-tag"
          style={{ background: trackColor(sel, w.track) + "22", color: trackColor(sel, w.track) }}
        >
          {trackIcon(sel, w.track)} {trackName(sel, w.track)}
        </span>
        담당 {pname(sel, w.ownerId)}
        {mineNow && (
          <>
            {" · "}
            <b style={{ color: "var(--accent)" }}>내 업무</b>
          </>
        )}
        {canEdit && (
          <button className="work-edit-btn" onClick={() => setMetaEditing((v) => !v)}>
            {metaEditing ? "닫기" : "✎ 업무 정보 수정"}
          </button>
        )}
      </div>

      {metaEditing && canEdit && (
        <EntityMetaForm sel={sel} entityId={entityId} onClose={() => setMetaEditing(false)} />
      )}

      <p className="section-label">
        현재 상태
        {hid > 0 && <span className="badge b-locked"> 비공개 {hid}</span>}
      </p>
      {!cur.length && <div className="empty" style={{ padding: 14 }}>표시할 클레임이 없습니다</div>}
      {cur.map((c) => (
        <div key={c.id}>
          <div className="attr-row">
            <span className="attr-key">{c.attr}</span>
            {c.oldVal && <span className="strike">{c.oldVal}</span>}
            <span className="attr-val">{c.val}</span>
            {trustBadge(c.trust)}
            {c.status === "pending" && <span className="badge b-pending">검토중</span>}
            <span className="meta" style={{ marginLeft: "auto" }}>
              {pname(sel, c.authorId)} · {fmtDate(c.createdAt)}
            </span>
            {canEdit && (
              <button
                className="edit-btn"
                onClick={() => setEditing(editing === c.id ? null : c.id)}
              >
                {editing === c.id ? "닫기" : "갱신"}
              </button>
            )}
          </div>
          <div className="src-quote">
            "{c.sourceText}"
            <div className="imp-track">
              <div
                className="imp-fill"
                style={{
                  width: Math.round(c.importance * 100) + "%",
                  background: stageColor(c.importance, 58),
                }}
              />
            </div>
          </div>
          {editing === c.id && (
            <ClaimForm sel={sel} entityId={entityId} base={c} onClose={() => setEditing(null)} />
          )}
        </div>
      ))}

      {canEdit && editing === "new" && (
        <ClaimForm sel={sel} entityId={entityId} base={null} onClose={() => setEditing(null)} />
      )}
      {canEdit && editing !== "new" && (
        <div className="add-claim-btn" onClick={() => setEditing("new")}>
          ＋ 속성 추가 / 진행 갱신
        </div>
      )}

      {hid > 0 && levelOf(curUserId) < 3 && (
        <div className="locked-note">
          🔒 현재 권한으로 볼 수 없는 클레임 {hid}건 (재무 데이터 또는 vis3)
        </div>
      )}

      <p className="section-label" style={{ marginTop: 18 }}>
        진행 타임라인{" "}
        <span className="meta" style={{ fontWeight: 400, textTransform: "none" }}>
          · 갱신 이력 보존
        </span>
      </p>
      <div className="tl">
        {hist.slice(0, 14).map((c) => (
          <div className="tl-item" key={c.id}>
            <span className="tl-date">{fmtDate(c.createdAt)}</span> {c.attr}{" "}
            {c.oldVal ? c.oldVal + "→" : ""}
            {c.val}{" "}
            <span style={{ color: stageColor(c.importance, 55) }}>
              {"▮".repeat(Math.round(c.importance * 5))}
            </span>{" "}
            <span style={{ color: "var(--text3)" }}>{pname(sel, c.authorId)}</span>
          </div>
        ))}
      </div>

      {rels.length > 0 && (
        <>
          <p className="section-label" style={{ marginTop: 18 }}>
            🔗 다른 업무와 연결
          </p>
          {rels.map((r, i) => {
            const cross = r.w.track !== w.track;
            return (
              <div
                key={i}
                className="rel-row"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                {cross && (
                  <span
                    className="track-tag"
                    style={{
                      background: trackColor(sel, r.w.track) + "22",
                      color: trackColor(sel, r.w.track),
                    }}
                  >
                    {trackName(sel, r.w.track)}
                  </span>
                )}
                {r.label} {r.dir}{" "}
                <a
                  onClick={() => {
                    s.setFocusId(r.w.id);
                    s.navigateTo({ kind: "entity", entityId: r.w.id });
                  }}
                >
                  {r.w.name}
                </a>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

// ── 업무 메타(이름·트랙·담당) 인라인 수정 (팝업 없음) ──
function EntityMetaForm({
  sel,
  entityId,
  onClose,
}: {
  sel: SelCtx;
  entityId: string;
  onClose: () => void;
}) {
  const e = sel.entitiesById[entityId];
  const updateEntity = useStore((s) => s.updateEntity);
  const [name, setName] = useState(e.name);
  const [track, setTrack] = useState<Track>(e.track);
  const [ownerId, setOwnerId] = useState(e.ownerId);
  const [etype, setEtype] = useState<EntityType>(e.etype);

  const ETYPES: { v: EntityType; label: string }[] = [
    { v: "deal", label: "딜" },
    { v: "project", label: "프로젝트" },
    { v: "issue", label: "이슈" },
    { v: "metric", label: "지표" },
    { v: "campaign", label: "캠페인" },
  ];

  const save = () => {
    if (!name.trim()) {
      toast("업무 이름을 입력하세요");
      return;
    }
    updateEntity(entityId, { name: name.trim(), track, ownerId, etype });
    onClose();
    toast(`<b>업무 정보 수정됨</b> · ${name.trim()}`);
  };

  return (
    <div className="edit-box">
      <div className="eb-head">✎ 업무 정보 수정</div>
      <div className="eb-row">
        <label>이름</label>
        <input value={name} onChange={(ev) => setName(ev.target.value)} />
      </div>
      <div className="eb-row">
        <label>트랙</label>
        <select value={track} onChange={(ev) => setTrack(ev.target.value as Track)}>
          {Object.keys(sel.tracks).map((t) => (
            <option value={t} key={t}>
              {trackName(sel, t)}
            </option>
          ))}
        </select>
      </div>
      <div className="eb-row">
        <label>유형</label>
        <select value={etype} onChange={(ev) => setEtype(ev.target.value as EntityType)}>
          {ETYPES.map((o) => (
            <option value={o.v} key={o.v}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="eb-row">
        <label>담당</label>
        <select value={ownerId} onChange={(ev) => setOwnerId(ev.target.value)}>
          {Object.values(sel.usersById).map((u) => (
            <option value={u.id} key={u.id}>
              {u.name} · {u.title}
            </option>
          ))}
        </select>
      </div>
      <div className="eb-actions">
        <button className="btn-s btn-accent" onClick={save}>
          저장
        </button>
        <button className="btn-s btn-ghost" onClick={onClose}>
          취소
        </button>
      </div>
    </div>
  );
}

// ── 클레임(속성) 추가/갱신: append-only ──
function ClaimForm({
  sel,
  entityId,
  base,
  onClose,
}: {
  sel: SelCtx;
  entityId: string;
  base: Claim | null;
  onClose: () => void;
}) {
  const isNew = !base;
  const [attr, setAttr] = useState(base?.attr ?? "");
  const [val, setVal] = useState("");
  const [imp, setImp] = useState(base ? Math.round(base.importance * 100) : 55);
  const [vis, setVis] = useState<Vis>((base?.vis ?? 2) as Vis);
  const addClaim = useStore((s) => s.addClaim);

  const existing = [
    ...new Set(useStore.getState().claims.filter((x) => x.entityId === entityId).map((x) => x.attr)),
  ];
  const common = ["단계", "진행률", "진행", "성능", "블로커", "요청", "규모", "리스크", "발견"];
  const opts = [...new Set([...existing, ...common])];

  const commit = () => {
    if (!attr.trim() || !val.trim()) {
      toast("속성과 값을 입력하세요");
      return;
    }
    const c = addClaim({
      entityId,
      attr: attr.trim(),
      val: val.trim(),
      oldVal: base ? base.val : null,
      vis,
      importance: imp / 100,
      sourceText: (base ? "갱신: " : "추가: ") + attr.trim() + " " + val.trim(),
    });
    onClose();
    toast(
      `<b>${base ? "갱신됨" : "추가됨"}</b> · ${sel.entitiesById[entityId].name} · ${attr} ${val}` +
        (c.status === "pending" ? " · 승인 대기" : ""),
    );
  };

  return (
    <div className="edit-box">
      <div className="eb-head">{isNew ? "＋ 새 속성 / 진행 갱신" : "✎ " + base!.attr + " 갱신"}</div>
      {!isNew && (
        <div className="eb-old">
          현재값 <span className="strike">{base!.val}</span> → 새 값으로 갱신 (이전 값은 이력에 보존)
        </div>
      )}
      {isNew && (
        <div className="eb-row">
          <label>속성</label>
          <input
            list="ebAttrList"
            placeholder="예: 단계, 진행, 블로커"
            value={attr}
            onChange={(e) => setAttr(e.target.value)}
          />
          <datalist id="ebAttrList">
            {opts.map((o) => (
              <option value={o} key={o} />
            ))}
          </datalist>
        </div>
      )}
      <div className="eb-row">
        <label>새 값</label>
        <input
          placeholder="예: 협상, 85%, 2억"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          autoFocus
        />
      </div>
      <div className="eb-row">
        <label>중요도</label>
        <input
          type="range"
          min={10}
          max={100}
          value={imp}
          onChange={(e) => setImp(+e.target.value)}
        />
        <span style={{ fontSize: 11, minWidth: 34 }}>{imp}%</span>
      </div>
      <div className="eb-row">
        <label>공개</label>
        <div className="eb-vis">
          {([
            [1, "팀"],
            [2, "관리자"],
            [3, "전사"],
          ] as [Vis, string][]).map(([v, lab]) => (
            <button key={v} className={vis === v ? "on" : ""} onClick={() => setVis(v)}>
              {lab}
            </button>
          ))}
        </div>
      </div>
      <div className="eb-actions">
        <button className="btn-s btn-accent" onClick={commit}>
          {isNew ? "추가" : "갱신"}
        </button>
        <button className="btn-s btn-ghost" onClick={onClose}>
          취소
        </button>
      </div>
    </div>
  );
}
