import { useEffect, useRef } from "react";
import { useStore, selCtx } from "../store";
import { CanvasController, type ControllerState } from "./controller";

export function CanvasView() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<CanvasController | null>(null);

  const view = useStore((s) => s.view);

  useEffect(() => {
    const cv = canvasRef.current!;
    const getState = (): ControllerState => {
      const s = useStore.getState();
      return {
        sel: selCtx(s),
        view: s.view,
        focusMode: s.focusMode,
        focusId: s.focusId,
        hoverId: s.hoverId,
      };
    };
    const ctrl = new CanvasController(
      cv,
      getState,
      (id) => {
        const st = useStore.getState();
        st.setFocusId(id);
        st.setPanel({ kind: "entity", entityId: id });
      },
      (id) => useStore.getState().setHoverId(id),
    );
    ctrlRef.current = ctrl;
    ctrl.start();
    const ro = new ResizeObserver(() => ctrl.resize());
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      ctrl.stop();
      ro.disconnect();
    };
  }, []);

  // 뷰 전환 시 카메라 프리셋 적용
  useEffect(() => {
    ctrlRef.current?.applyView(view);
  }, [view]);

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <canvas ref={canvasRef} />
    </div>
  );
}
