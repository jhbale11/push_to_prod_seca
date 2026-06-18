import type {
  RawDataset,
  Model,
  Entity,
  EntityType,
  Claim,
  Relation,
  User,
  Track,
  Vis,
  Trust,
  ClaimStatus,
} from "./types";

// 레벨: 대표=3, 재무=3, 리드(영업/ML/CS)=2, 그 외=1
export function levelOf(personId: string): 1 | 2 | 3 {
  if (personId === "p_jihyun" || personId === "p_jaeho") return 3;
  if (personId === "p_sujin" || personId === "p_seoyeon" || personId === "p_junho")
    return 2;
  return 1;
}

const GROUPS: [keyof RawDataset["seed"], EntityType][] = [
  ["accounts", "account"],
  ["deals", "deal"],
  ["projects", "project"],
  ["issues", "issue"],
  ["metrics", "metric"],
  ["campaigns", "campaign"],
];

/** 데이터셋 원본 → 정규화된 인메모리 모델. baseTime 기준으로 createdAt 계산. */
export function buildModel(raw: RawDataset, baseTime: number): Model {
  // 1) 엔티티 수집
  const entities: Entity[] = [];
  for (const [group, etype] of GROUPS) {
    const list = (raw.seed as any)[group] as
      | { id: string; name: string; track: string; owner?: string }[]
      | undefined;
    if (!list) continue;
    for (const item of list) {
      entities.push({
        id: item.id,
        name: item.name,
        etype,
        track: item.track as Track,
        ownerId: item.owner ?? "",
      });
    }
  }
  const entitiesById: Record<string, Entity> = {};
  entities.forEach((e) => (entitiesById[e.id] = e));

  // 2) 관계
  const relations: Relation[] = raw.relations.map((r) => ({
    fromId: r[0],
    toId: r[1],
    label: r[2],
  }));

  // 3) owner 보강: 담당/관리 관계로부터 (명시 owner 없을 때)
  for (const r of relations) {
    if (r.label !== "담당" && r.label !== "관리") continue;
    const ent = entitiesById[r.toId];
    if (ent && !ent.ownerId) ent.ownerId = r.fromId;
  }

  // 4) 사용자
  const users: User[] = raw.seed.people.map((p) => ({
    id: p.id,
    name: p.name,
    title: p.title,
    dept: p.dept,
    tracks: p.tracks as Track[],
    level: levelOf(p.id),
  }));
  const usersById: Record<string, User> = {};
  users.forEach((u) => (usersById[u.id] = u));

  // 5) 클레임 (id 부여, age → createdAt)
  const claims: Claim[] = raw.claims.map((c, i) => ({
    id: 1000 + i,
    entityId: c.e,
    attr: c.attr,
    val: c.val,
    oldVal: c.old ?? null,
    vis: c.vis as Vis,
    authorId: c.by,
    sourceText: c.src,
    importance: c.imp ?? 0.5,
    trust: c.trust as Trust,
    status: c.status as ClaimStatus,
    target: (c.target ?? c.vis) as Vis,
    cited: c.cited ?? [],
    createdAt: baseTime - (c.age ?? 0) * 60000,
    rawDocId: c.raw_doc_id,
  }));

  return {
    tracks: raw.tracks,
    entities,
    entitiesById,
    relations,
    claims,
    users,
    usersById,
  };
}
