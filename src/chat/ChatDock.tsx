import { useState } from "react";
import { useStore } from "../store";
import { PRESETS } from "../presets";
import { runPreset, runChat, runCapture, type Attachment } from "../actions";
import type { ChatMode, ExtractFormat } from "../../shared/types";

const MODES: { m: ChatMode; icon: string; label: string }[] = [
  { m: "ask", icon: "💬", label: "질문" },
  { m: "capture", icon: "✏️", label: "기록" },
  { m: "extract", icon: "📑", label: "추출" },
  { m: "view", icon: "🎥", label: "뷰" },
];
const MODE_HINT: Record<ChatMode, string> = {
  ask: "질문 → 우측에 답변",
  capture: "기록 → 온톨로지에 커밋",
  extract: "추출 → 우측에 양식 미리보기",
  view: "뷰 조정 → 카메라 이동",
};
const MODE_PH: Record<ChatMode, string> = {
  ask: "무엇이든 물어보세요. 예: 오늘 내가 집중할 일은?",
  capture: "진행 상황·회의 내역을 기록하세요. 첨부도 가능합니다.",
  extract: "무엇을 어떤 양식으로? 예: 리스크 보고서, 이번 주 미팅 엑셀, 이사회 PPT",
  view: "뷰를 바꿔보세요. 예: 정면에서, 위에서, 집중 모드",
};
const FMTS: { f: ExtractFormat; label: string }[] = [
  { f: "pdf", label: "PDF" },
  { f: "csv", label: "CSV" },
  { f: "ppt", label: "PPT" },
];
const PRESET_LAB: Record<ChatMode, string> = {
  ask: "💬 질문 추천",
  capture: "📥 기록 체험",
  extract: "📑 추출 추천",
  view: "🎥 뷰 전환",
};

export function ChatDock() {
  const chatMode = useStore((s) => s.chatMode);
  const setChatMode = useStore((s) => s.setChatMode);
  const extractFmt = useStore((s) => s.extractFmt);
  const setExtractFmt = useStore((s) => s.setExtractFmt);
  const [input, setInput] = useState("");
  const [atts, setAtts] = useState<Attachment[]>([]);

  const send = () => {
    const q = input.trim();
    if (!q && !atts.length) return;
    if (chatMode === "capture") {
      runCapture(q, atts);
      setAtts([]);
    } else {
      runChat(q || "내 업무 요약");
    }
    setInput("");
  };

  return (
    <div className="dock">
      {(() => {
        const list = PRESETS.filter((p) => p.mode === chatMode);
        if (!list.length) return null;
        return (
          <div className="preset-bar">
            <span className="preset-grp-lab">{PRESET_LAB[chatMode]}</span>
            {list.map((p) => (
              <button
                key={p.id}
                className={`preset-chip pc-${p.mode}`}
                title={p.note}
                onClick={() => runPreset(p)}
              >
                {p.chip}
                <span className="pl">{p.pl}</span>
              </button>
            ))}
          </div>
        );
      })()}

      <div className="dock-modes">
        {MODES.map((m) => (
          <button
            key={m.m}
            className={`dock-mode m-${m.m}${chatMode === m.m ? " on" : ""}`}
            onClick={() => setChatMode(m.m)}
          >
            <span className="mi">{m.icon}</span>
            {m.label}
          </button>
        ))}
      </div>

      {chatMode === "extract" && (
        <div className="fmt-sub">
          {FMTS.map((f) => (
            <button
              key={f.f}
              className={extractFmt === f.f ? "on" : ""}
              onClick={() => setExtractFmt(f.f)}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {atts.length > 0 && (
        <div className="dock-atts">
          {atts.map((a, i) => (
            <span key={i} className="att-chip">
              <span className="ic">{a.kind}</span>
              {a.name}
              <button onClick={() => setAtts(atts.filter((_, j) => j !== i))}>×</button>
            </span>
          ))}
        </div>
      )}

      <div className={`dock-box m-${chatMode}`}>
        {chatMode === "capture" && (
          <button
            className="attbtn"
            title="첨부"
            onClick={() => setAtts([...atts, { kind: "PDF", name: "보고서.pdf" }])}
          >
            📎
          </button>
        )}
        <textarea
          rows={1}
          placeholder={MODE_PH[chatMode]}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="send" onClick={send}>
          ↑
        </button>
      </div>
      <div className="mode-hint">{MODE_HINT[chatMode]}</div>
    </div>
  );
}
