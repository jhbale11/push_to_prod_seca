import type { ChatMode, ExtractFormat } from "../shared/types";

export interface Preset {
  id: string;
  chip: string;
  pl: "권한" | "파급" | "모순";
  query: string;
  mode: ChatMode;
  format?: ExtractFormat;
  focus?: string;
  note: string;
}

export const PRESETS: Preset[] = [
  {
    id: "investor",
    chip: "투자자 업데이트 정리",
    pl: "권한",
    mode: "extract",
    format: "ppt",
    query: "이번 달 투자자 업데이트용으로 핵심 지표와 계약 현황을 정리해줘",
    note: "권한별로 재무 지표가 포함/제외됨을 보여준다.",
  },
  {
    id: "risk",
    chip: "지금 위험한 것",
    pl: "파급",
    mode: "ask",
    query: "지금 진행을 막고 있는 블로커와 리스크를 중요도순으로 정리해줘",
    note: "한빛 온프레 요구·RAG 정확도·추론비용 등 블로커가 출처와 함께 뜬다.",
  },
  {
    id: "hanbit",
    chip: "한빛물산은 어떻게 돼가",
    pl: "파급",
    mode: "ask",
    focus: "d_hanbit",
    query: "한빛물산 AI도입 계약의 현재 상황과 회사에 미치는 영향을 설명해줘",
    note: "3억→2억 변화와 ARR·투자자업데이트 파급.",
  },
  {
    id: "mismatch",
    chip: "숫자가 안 맞는 곳",
    pl: "모순",
    mode: "ask",
    focus: "cm_investor_update",
    query: "영업과 재무의 숫자가 어긋나는 부분이 있으면 찾아서 설명해줘",
    note: "신규 계약 3건 vs 매출 인식 2건, 체결확률 50%/70% 충돌을 LLM이 짚어낸다.",
  },
];
