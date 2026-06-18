import type { Cam } from "./render";

export type ViewKey = "worm" | "front" | "top";

// 뷰 프리셋: worm=ISO, front=진행×중요도, top=진행×트랙
export const CAMERA_PRESETS: Record<ViewKey, Pick<Cam, "ry" | "rx">> = {
  worm: { ry: 0.55, rx: 0.3 },
  front: { ry: 0.12, rx: 0.08 },
  top: { ry: 0.12, rx: 1.32 },
};

export function presetFor(view: string): Pick<Cam, "ry" | "rx"> | null {
  if (view === "worm" || view === "front" || view === "top")
    return CAMERA_PRESETS[view];
  return null;
}
