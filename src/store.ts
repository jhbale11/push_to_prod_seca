import { create } from "zustand";
import { MODEL } from "./seed";
import type {
  Claim,
  Entity,
  Relation,
  TrackInfo,
  User,
  Vis,
  ViewMode,
  FocusMode,
  ChatMode,
  ExtractFormat,
  AskResult,
  ExtractResult,
} from "../shared/types";
import type { SelCtx } from "./selectors";
import { levelOf } from "../shared/model";
import type { Preset } from "./presets";

export type LLMPhase = "permission" | "select" | "calling" | "done";

export type Panel =
  | { kind: "board" }
  | { kind: "entity"; entityId: string }
  | { kind: "view"; applied: string }
  | {
      kind: "captured";
      created: Claim[];
      note: string;
      entityIds: string[];
      primaryId: string;
      fallback?: boolean;
      docName?: string;
      docText?: string;
    }
  | {
      kind: "phases";
      query: string;
      mode: ChatMode;
      preset?: Preset;
      phase: LLMPhase;
      visibleCount?: number;
      pickedCount?: number;
      docName?: string;
      docText?: string;
    }
  | {
      kind: "ask";
      query: string;
      result: AskResult;
      usedClaimIds: number[];
      visibleCount: number;
      fallback?: boolean;
      model?: string;
    }
  | {
      kind: "extract";
      query: string;
      result: ExtractResult;
      usedClaimIds: number[];
      visibleCount: number;
      fallback?: boolean;
      model?: string;
    };

interface StoreState {
  // model
  entitiesById: Record<string, Entity>;
  claims: Claim[];
  relations: Relation[];
  tracks: Record<string, TrackInfo>;
  usersById: Record<string, User>;
  // session
  curUserId: string;
  focusMode: FocusMode;
  view: ViewMode;
  chatMode: ChatMode;
  extractFmt: ExtractFormat;
  focusId: string | null;
  hoverId: string | null;
  editingClaim: number | "new" | null;
  panel: Panel;
  panelHistory: Panel[];
  cidCounter: number;
  // actions
  setUser: (id: string) => void;
  setFocusMode: (f: FocusMode) => void;
  setView: (v: ViewMode) => void;
  setChatMode: (m: ChatMode) => void;
  setExtractFmt: (f: ExtractFormat) => void;
  setFocusId: (id: string | null) => void;
  setHoverId: (id: string | null) => void;
  setEditingClaim: (c: number | "new" | null) => void;
  setPanel: (p: Panel) => void;
  navigateTo: (p: Panel) => void;
  back: () => void;
  addClaim: (input: NewClaimInput) => Claim;
  renameEntity: (id: string, name: string) => void;
  updateEntity: (id: string, patch: Partial<Entity>) => void;
  createEntity: (e: Entity) => void;
  addRelation: (r: Relation) => void;
}

export interface NewClaimInput {
  entityId: string;
  attr: string;
  val: string;
  oldVal?: string | null;
  vis: Vis;
  importance: number;
  sourceText: string;
}

const initialCid =
  Math.max(0, ...MODEL.claims.map((c) => c.id)) + 1;

export const useStore = create<StoreState>((set, get) => ({
  entitiesById: { ...MODEL.entitiesById },
  claims: MODEL.claims.slice(),
  relations: MODEL.relations.slice(),
  tracks: MODEL.tracks,
  usersById: MODEL.usersById,

  curUserId: "p_sujin",
  focusMode: "mine",
  view: "worm",
  chatMode: "ask",
  extractFmt: "pdf",
  focusId: null,
  hoverId: null,
  editingClaim: null,
  panel: { kind: "board" },
  panelHistory: [],
  cidCounter: initialCid,

  setUser: (id) => set({ curUserId: id, editingClaim: null }),
  setFocusMode: (f) => set({ focusMode: f }),
  setView: (v) => set({ view: v }),
  setChatMode: (m) => set({ chatMode: m }),
  setExtractFmt: (f) => set({ extractFmt: f }),
  setFocusId: (id) => set({ focusId: id }),
  setHoverId: (id) => set({ hoverId: id }),
  setEditingClaim: (c) => set({ editingClaim: c }),
  // 새 맥락으로 전환 (히스토리 초기화)
  setPanel: (p) => set({ panel: p, panelHistory: [] }),
  // 현재 패널을 히스토리에 쌓고 이동 (출처 확인 후 돌아올 수 있게)
  navigateTo: (p) => {
    const st = get();
    set({ panel: p, panelHistory: [...st.panelHistory, st.panel] });
  },
  back: () => {
    const st = get();
    if (!st.panelHistory.length) return;
    const prev = st.panelHistory[st.panelHistory.length - 1];
    set({ panel: prev, panelHistory: st.panelHistory.slice(0, -1) });
  },

  addClaim: (input) => {
    const st = get();
    const user = st.usersById[st.curUserId];
    const id = st.cidCounter;
    const status: Claim["status"] =
      input.vis >= 3 && user.level < 3 ? "pending" : "promoted";
    const claim: Claim = {
      id,
      entityId: input.entityId,
      attr: input.attr,
      val: input.val,
      oldVal: input.oldVal ?? null,
      vis: input.vis,
      authorId: st.curUserId,
      sourceText: input.sourceText,
      importance: input.importance,
      trust: "auto",
      status,
      target: input.vis,
      cited: [],
      createdAt: Date.now(),
    };
    set({ claims: [...st.claims, claim], cidCounter: id + 1, editingClaim: null });
    return claim;
  },

  renameEntity: (id, name) => {
    const st = get();
    const e = st.entitiesById[id];
    if (!e) return;
    set({ entitiesById: { ...st.entitiesById, [id]: { ...e, name } } });
  },

  updateEntity: (id, patch) => {
    const st = get();
    const e = st.entitiesById[id];
    if (!e) return;
    set({ entitiesById: { ...st.entitiesById, [id]: { ...e, ...patch } } });
  },

  createEntity: (e) => {
    const st = get();
    set({ entitiesById: { ...st.entitiesById, [e.id]: e } });
  },

  addRelation: (r) => {
    const st = get();
    set({ relations: [...st.relations, r] });
  },
}));

export function selCtx(s: StoreState): SelCtx {
  return {
    claims: s.claims,
    entitiesById: s.entitiesById,
    relations: s.relations,
    tracks: s.tracks,
    usersById: s.usersById,
    user: s.usersById[s.curUserId],
  };
}

export { levelOf };
