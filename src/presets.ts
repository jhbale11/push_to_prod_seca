import type { ChatMode, ExtractFormat } from "../shared/types";

export interface Preset {
  id: string;
  chip: string;
  pl: string; // 칩 배지 (문서형식 또는 펀치라인)
  query: string;
  mode: ChatMode; // 어떤 모드의 프리셋인지 (기록/질문/추출/뷰)
  format?: ExtractFormat;
  focus?: string;
  note: string;
  doc?: string; // public/ 원문 파일명 (capture 프리셋)
  attachKind?: string; // 첨부 칩 종류 표시
}

export const PRESETS: Preset[] = [
  // ── 기록(capture): 원문 문서 → 온톨로지 클레임 ──
  {
    id: "cap_hanbit",
    chip: "한빛 고객 회신 메일",
    pl: "EML",
    mode: "capture",
    query: "",
    doc: "2026-06-18_hanbit_customer_reply.eml",
    attachKind: "EML",
    note: "고객 회신을 한빛 딜에 기록 (2억·2년약정·구매요청서 미발행)",
  },
  {
    id: "cap_weekly",
    chip: "영업 주간보고",
    pl: "MD",
    mode: "capture",
    query: "",
    doc: "2026-06-03_sales_weekly.md",
    attachKind: "MD",
    note: "주간보고 한 장을 여러 딜·이슈로 분해해 기록",
  },
  {
    id: "cap_pipeline",
    chip: "영업 파이프라인",
    pl: "CSV",
    mode: "capture",
    query: "",
    doc: "2026-06-11_sales_pipeline.csv",
    attachKind: "CSV",
    note: "파이프라인 표의 각 행을 딜로 기록",
  },
  {
    id: "cap_finance",
    chip: "재무 슬랙 스레드",
    pl: "TXT",
    mode: "capture",
    query: "",
    doc: "2026-06-16_finance_slack_revenue.txt",
    attachKind: "TXT",
    note: "재무 슬랙을 지표·딜 클레임으로 기록 (권한 높게)",
  },
  {
    id: "cap_invdm",
    chip: "투자자 DM",
    pl: "TXT",
    mode: "capture",
    query: "",
    doc: "2026-06-17_investor_update_dm.txt",
    attachKind: "TXT",
    note: "투자자 업데이트 DM을 기록",
  },
  {
    id: "cap_invdraft",
    chip: "투자자 업데이트 초안",
    pl: "MD",
    mode: "capture",
    query: "",
    doc: "2026-06-17_investor_update_draft.md",
    attachKind: "MD",
    note: "투자자 초안의 숫자·리스크를 기록",
  },
  {
    id: "cap_audit",
    chip: "감사 출처 요청 메일",
    pl: "EML",
    mode: "capture",
    query: "",
    doc: "2026-06-18_audit_and_board_request.eml",
    attachKind: "EML",
    note: "감사/실사 출처 확인 요청을 기록",
  },

  // ── 질문(ask) ──
  {
    id: "risk",
    chip: "지금 위험한 것",
    pl: "파급",
    mode: "ask",
    query: "지금 진행을 막고 있는 블로커와 리스크를 중요도순으로 정리해줘",
    note: "온프레 요구·정확도·AI 서버 비용 등 블로커가 출처와 함께.",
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
    note: "신규 계약 3건 vs 실제 입금 2건, 체결확률 50/70 충돌.",
  },

  // ── 추출(extract) ──
  {
    id: "ext_investor_ppt",
    chip: "투자자 업데이트 PPT",
    pl: "PPT",
    mode: "extract",
    format: "ppt",
    query: "이번 달 투자자 업데이트용으로 핵심 지표와 계약 현황을 정리해줘",
    note: "권한별 재무 포함/제외. 같은 기록을 PPT로.",
  },
  {
    id: "ext_pipeline_csv",
    chip: "영업 파이프라인 표",
    pl: "CSV",
    mode: "extract",
    format: "csv",
    query: "영업 딜의 단계·규모·확률·담당을 표로 정리해줘",
    note: "딜 현황을 CSV로 다운로드.",
  },
  {
    id: "ext_risk_pdf",
    chip: "리스크 보고서",
    pl: "PDF",
    mode: "extract",
    format: "pdf",
    query: "지금 진행을 막는 블로커와 리스크를 보고서로 정리해줘",
    note: "블로커·리스크를 문서(PDF)로.",
  },

  // ── 뷰 전환(view) ──
  {
    id: "view_graph",
    chip: "관계 그래프로",
    pl: "뷰",
    mode: "view",
    query: "업무 간 관계를 관계 그래프로 보여줘",
    note: "노드=업무, 선=의존 관계.",
  },
  {
    id: "view_front",
    chip: "정면(시간×중요도)",
    pl: "뷰",
    mode: "view",
    query: "정면에서 시간과 중요도 평면으로 보여줘",
    note: "가로=시간, 세로=중요도.",
  },
  {
    id: "view_top",
    chip: "위에서(시간×트랙)",
    pl: "뷰",
    mode: "view",
    query: "위에서 시간과 트랙 평면으로 보여줘",
    note: "가로=시간, 깊이=트랙.",
  },
  {
    id: "view_focus",
    chip: "내가 집중할 일만",
    pl: "뷰",
    mode: "view",
    query: "내가 집중할 중요한 업무만 선명하게 보여줘",
    note: "집중 모드: 내 중요 업무만 선명.",
  },
];
