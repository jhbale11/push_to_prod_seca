import { useStore, selCtx } from "../store";
import { trackColor } from "../selectors";
import { LLMPhases } from "./LLMPhases";
import { AskResult } from "./AskResult";
import { ExtractPreview } from "./ExtractPreview";
import { EntityPanel } from "./EntityPanel";
import { CapturedPanel } from "./CapturedPanel";
import { ViewPanel } from "./ViewPanel";

interface HeaderInfo {
  mode: string;
  badge: string;
  title: string;
  track?: string;
}

const BACK_LABEL: Record<string, string> = {
  ask: "답변으로",
  extract: "미리보기로",
  entity: "이전 업무로",
  captured: "기록으로",
  phases: "처리로",
  view: "뷰 안내로",
  board: "보드로",
};

export function SidePanel() {
  const panel = useStore((s) => s.panel);
  const history = useStore((s) => s.panelHistory);
  const back = useStore((s) => s.back);
  // 엔티티/클레임 변경 시 헤더(이름·트랙)도 갱신되도록 구독
  useStore((s) => s.entitiesById);
  useStore((s) => s.claims);
  const s = useStore.getState();
  const sel = selCtx(s);
  const prev = history.length ? history[history.length - 1] : null;

  let header: HeaderInfo = { mode: "mode-ask", badge: "안내", title: "워크 보드" };
  let body: React.ReactNode = null;

  switch (panel.kind) {
    case "phases":
      header = { mode: "mode-know", badge: "LLM 처리", title: "LLM 처리 중" };
      body = <LLMPhases />;
      break;
    case "ask":
      header = { mode: "mode-ask", badge: "답변", title: "LLM 응답" };
      body = <AskResult />;
      break;
    case "extract":
      header = { mode: "mode-extract", badge: "추출 미리보기", title: "추출 미리보기" };
      body = <ExtractPreview />;
      break;
    case "entity": {
      const e = sel.entitiesById[panel.entityId];
      header = { mode: "mode-know", badge: "지식", title: e?.name ?? "업무", track: e?.track };
      body = <EntityPanel key={panel.entityId} entityId={panel.entityId} />;
      break;
    }
    case "captured": {
      const e = sel.entitiesById[panel.primaryId];
      header = {
        mode: "mode-know",
        badge: "기록됨",
        title:
          panel.entityIds.length > 1
            ? `${panel.entityIds.length}개 업무 · 기록됨`
            : (e?.name ?? "업무") + " · 기록됨",
        track: e?.track,
      };
      body = <CapturedPanel />;
      break;
    }
    case "view":
      header = { mode: "mode-view", badge: "뷰 안내", title: "뷰 안내" };
      body = <ViewPanel applied={panel.applied} />;
      break;
    default:
      header = { mode: "mode-ask", badge: "안내", title: "워크 보드" };
      body = (
        <div className="empty">
          <div className="big">SECA 워크 보드</div>
          좌측에서 업무를 클릭하거나,
          <br />
          아래 채팅으로 질문·기록·추출하세요.
        </div>
      );
  }

  return (
    <div className="side">
      {prev && (
        <button className="side-back" onClick={back}>
          ← {BACK_LABEL[prev.kind] ?? "뒤로"}
        </button>
      )}
      <div className="side-head">
        <span className={`side-mode ${header.mode}`}>{header.badge}</span>
        <span className="side-title">
          {header.track && (
            <span className="track-dot" style={{ background: trackColor(sel, header.track) }} />
          )}
          <span className="t">{header.title}</span>
        </span>
        <span className="meta"></span>
      </div>
      <div className="side-body">{body}</div>
    </div>
  );
}
