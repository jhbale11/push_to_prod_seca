import { useEffect } from "react";
import { useStore, selCtx } from "./store";
import { topMineWork } from "./selectors";
import { CanvasView } from "./canvas/CanvasView";
import { FocusBar, FocusCard, PermBar, Legend } from "./canvas/Overlays";
import { ChatDock } from "./chat/ChatDock";
import { SidePanel } from "./panel/SidePanel";

const ROLE_IDS = ["p_jihyun", "p_jaeho", "p_seoyeon", "p_sujin", "p_junho", "p_minsu"];
const AV_COLOR: Record<string, string> = {
  p_jihyun: "#a32d2d",
  p_jaeho: "#c0556b",
  p_seoyeon: "#6a5cf0",
  p_minsu: "#7c6cf5",
  p_jiho: "#9385f7",
  p_sujin: "#0e9488",
  p_doyun: "#14b8a6",
  p_hayoon: "#3b82d6",
  p_junho: "#d6772b",
  p_yerin: "#e09454",
  p_nara: "#b8690b",
};

export function App() {
  const curUserId = useStore((s) => s.curUserId);
  const setUser = useStore((s) => s.setUser);
  const usersById = useStore((s) => s.usersById);
  const user = usersById[curUserId];

  const focusTopMine = () => {
    const s = useStore.getState();
    const top = topMineWork(selCtx(s));
    if (top) {
      s.setFocusId(top);
      s.setPanel({ kind: "entity", entityId: top });
    }
  };

  // 최초 진입: 내 가장 중요한 업무로 포커스
  useEffect(() => {
    focusTopMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeRole = (id: string) => {
    setUser(id);
    // 역할 전환 후 그 사람의 가장 중요한 업무로 이동
    setTimeout(focusTopMine, 0);
  };

  return (
    <div className="app">
      <div className="topbar">
        <span className="brand">
          <span className="dot" />
          SECA 워크 보드
        </span>
        <div className="spacer" />
        <div className="role-seg">
          {ROLE_IDS.map((id) => {
            const u = usersById[id];
            return (
              <button
                key={id}
                className={curUserId === id ? "on" : ""}
                onClick={() => changeRole(id)}
              >
                {u.name}·{u.title.split(" ")[0]}
              </button>
            );
          })}
        </div>
        <div className="user-chip">
          <span className="avatar" style={{ background: AV_COLOR[curUserId] }}>
            {user.name[0]}
          </span>
          <span>{user.name}</span>
        </div>
      </div>

      <div className="main">
        <div className="canvas-wrap-outer">
          <CanvasView />
          <FocusBar />
          <FocusCard />
          <PermBar />
          <Legend />
          <ChatDock />
          <div className="toast" id="toast" />
        </div>
        <SidePanel />
      </div>
    </div>
  );
}
