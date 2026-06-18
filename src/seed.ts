import worm from "./seca-worm-data.json";
import { buildModel } from "../shared/model";
import type { Model, RawDataset, TrackInfo } from "../shared/types";

// 트랙 메타(색·아이콘)는 원문 데이터에 없어 여기서 정의한다.
const TRACKS: Record<string, TrackInfo> = {
  sales: { name: "영업", color: "#6a5cf0", icon: "🤝" },
  ml: { name: "ML팀", color: "#0e9488", icon: "🧠" },
  platform: { name: "플랫폼", color: "#3b82d6", icon: "⚙️" },
  cs: { name: "고객성공", color: "#d6772b", icon: "💬" },
  exec: { name: "경영·재무", color: "#a32d2d", icon: "🔒" },
  mktg: { name: "마케팅", color: "#b8690b", icon: "📣" },
};

const GROUP_KEYS = ["accounts", "deals", "projects", "issues", "metrics", "campaigns"];

// seca_worm_claims_from_raw.json (SEED.works/SEED_CLAIMS 스키마) → RawDataset 변환
function fromWorm(w: any): RawDataset {
  const seed: any = {
    people: (w.SEED?.people ?? []).map((p: any) => ({
      id: p.id,
      name: p.name,
      dept: p.dept,
      title: p.title,
      tracks: p.tracks ?? [],
    })),
  };
  GROUP_KEYS.forEach((g) => (seed[g] = []));
  (w.SEED?.works ?? []).forEach((wk: any) => {
    const g = wk.etype && seed[wk.etype] ? wk.etype : "projects";
    seed[g].push({ id: wk.id, name: wk.name, track: wk.track, owner: wk.owner });
  });

  const relations = (w.SEED_RELATIONS ?? []).map((r: any) => [r[0], r[1], r[2]]);

  const claims = (w.SEED_CLAIMS ?? []).map((c: any) => ({
    e: c.w,
    attr: c.attr,
    val: c.val,
    old: c.old ?? null,
    vis: c.vis,
    by: c.by,
    src: c.src,
    age: c.age,
    status: c.status,
    trust: c.trust,
    imp: c.imp,
    target: c.target,
    cited: c.cited ?? [],
    raw_doc_id: c.raw_doc_id,
  }));

  return { seed, tracks: TRACKS, relations, claims };
}

export const MODEL: Model = buildModel(fromWorm(worm), Date.now());
