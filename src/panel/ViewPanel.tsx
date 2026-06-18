const AXES: [string, string, string, string][] = [
  ["X", "시간", "왼쪽 과거·완료 → 지금(보라선) → 오른쪽 미래·예정", "#6a5cf0"],
  ["Y", "중요도", "위로 갈수록 중요/긴급", "#b03b3b"],
  ["Z", "업무 유형", "영업·IR·개발·미팅·데이터 레인", "#2563a8"],
];

export function ViewPanel({ applied }: { applied: string }) {
  return (
    <>
      <div className="card soft" style={{ fontSize: 13, lineHeight: 1.6 }}>
        적용됨: <b>{applied}</b>
      </div>
      <p className="section-label" style={{ marginTop: 14 }}>
        3축 구성
      </p>
      {AXES.map((a) => (
        <div className="viewexp-axis" key={a[0]}>
          <span className="ax" style={{ background: a[3] }}>
            {a[0]}
          </span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 500 }}>{a[1]}</div>
            <div className="meta">{a[2]}</div>
          </div>
        </div>
      ))}
      <p className="section-label" style={{ marginTop: 14 }}>
        집중 필터
      </p>
      <div style={{ fontSize: 12, color: "var(--text2)", lineHeight: 1.8 }}>
        <b>전체</b> 전사의 모든 업무
        <br />
        <b>내 업무</b> 내 담당+관심만 선명, 나머지 흐림
        <br />
        <b>집중</b> 내 중요 업무만 선명, 나머지 흐림
      </div>
      <p className="section-label" style={{ marginTop: 14 }}>
        읽는 법
      </p>
      <div style={{ fontSize: 12, color: "var(--text2)", lineHeight: 1.8 }}>
        가로=시간(과거→미래), 보라 점선=지금
        <br />
        머리가 지금선 왼쪽=완료, 오른쪽으로 뻗음=진행/예정
        <br />
        색=진행 단계(파랑→주황) · 굵기=중요도
        <br />
        ◆=블로커 · 점선=승인대기 · 주황링=충돌
      </div>
    </>
  );
}
