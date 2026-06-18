// 서버와 클라이언트가 공유하는 도메인 타입

export type Track = "sales" | "ml" | "platform" | "cs" | "exec" | "mktg";
export type EntityType =
  | "deal"
  | "project"
  | "issue"
  | "metric"
  | "campaign"
  | "account";
export type Vis = 1 | 2 | 3;
export type Trust = "auto" | "confirmed" | "conflict";
export type ClaimStatus = "pending" | "promoted" | "held";

export interface TrackInfo {
  name: string;
  color: string;
  icon: string;
}

export interface Entity {
  id: string;
  name: string;
  etype: EntityType;
  track: Track;
  ownerId: string;
}

export interface Relation {
  fromId: string;
  toId: string;
  label: string;
}

export interface Claim {
  id: number;
  entityId: string;
  attr: string;
  val: string;
  oldVal: string | null;
  vis: Vis;
  authorId: string;
  sourceText: string;
  importance: number;
  trust: Trust;
  status: ClaimStatus;
  target: Vis;
  cited: string[];
  createdAt: number; // epoch ms
  rawDocId?: string; // 원문 문서 id (provenance)
}

export interface User {
  id: string;
  name: string;
  title: string;
  dept: Track | string;
  tracks: Track[];
  level: 1 | 2 | 3;
}

export type ExtractFormat = "pdf" | "csv" | "ppt";
export type ViewMode = "worm" | "front" | "top" | "graph";
export type FocusMode = "all" | "mine" | "focus";
export type ChatMode = "ask" | "capture" | "extract" | "view";

export interface AskPoint {
  text: string;
  claimIds: number[];
}
export interface AskResult {
  summary: string;
  points: AskPoint[];
}

// 추출 양식별 spec
// pdf = 문서형 보고서, csv = 표, ppt = 슬라이드
export interface PdfSpec {
  title: string;
  subtitle?: string;
  sections: {
    entityId: string;
    summary: string;
    bullets: string[];
    claimIds: number[];
  }[];
}
export interface CsvSpec {
  columns: string[];
  rows: { cells: string[]; claimIds: number[] }[];
}
export interface PptSpec {
  title: string;
  slides: {
    title: string;
    chips: string[];
    bullets: string[];
    claimIds: number[];
  }[];
}
export type ExtractSpec = PdfSpec | CsvSpec | PptSpec;

export interface ExtractResult {
  format: ExtractFormat;
  spec: ExtractSpec;
}

// 공통 에이전트 응답 메타
export interface AgentMeta {
  usedClaimIds: number[];
  visibleCount: number;
  fallback: boolean;
  model: string;
}

// 지식 입력 에이전트 결과 (한 문서 → 여러 업무로 기록 가능)
export interface CaptureClaim {
  attr: string;
  val: string;
  oldVal: string | null;
  vis: Vis;
  importance: number;
  src?: string;
}
export interface CaptureTarget {
  entityId: string | null; // 기존 엔티티 매칭 (null이면 신규)
  newEntityName: string | null;
  newEntityTrack: Track | null;
  newEntityType: EntityType | null;
  claims: CaptureClaim[];
}
export interface CaptureResult {
  targets: CaptureTarget[];
  note: string;
}

// 뷰 조절 에이전트 결과
export interface ViewCommand {
  view: ViewMode | null;
  focusMode: FocusMode | null;
  focusEntityId: string | null;
  explanation: string;
}

// 데이터셋 원본 형태
export interface RawDataset {
  seed: {
    people: {
      id: string;
      name: string;
      dept: string;
      title: string;
      tracks: string[];
    }[];
    accounts?: { id: string; name: string; track: string }[];
    deals?: { id: string; name: string; track: string; owner?: string; account?: string }[];
    projects?: { id: string; name: string; track: string; owner?: string }[];
    issues?: { id: string; name: string; track: string; owner?: string }[];
    metrics?: { id: string; name: string; track: string; owner?: string }[];
    campaigns?: { id: string; name: string; track: string; owner?: string }[];
  };
  tracks: Record<string, TrackInfo>;
  relations: [string, string, string][];
  claims: {
    e: string;
    attr: string;
    val: string;
    old: string | null;
    vis: number;
    by: string;
    src: string;
    age: number;
    status: string;
    trust: string;
    imp: number;
    target?: number;
    cited?: string[];
    raw_doc_id?: string;
  }[];
}

export interface Model {
  tracks: Record<string, TrackInfo>;
  entities: Entity[];
  entitiesById: Record<string, Entity>;
  relations: Relation[];
  claims: Claim[];
  users: User[];
  usersById: Record<string, User>;
}
