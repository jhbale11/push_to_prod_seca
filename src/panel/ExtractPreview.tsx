import { useStore, selCtx } from "../store";
import { entityName } from "../selectors";
import { extractAs, doExport } from "../actions";
import type { CsvSpec, ExtractFormat, PdfSpec, PptSpec } from "../../shared/types";

const FMTS: { f: ExtractFormat; label: string }[] = [
  { f: "pdf", label: "PDF" },
  { f: "csv", label: "CSV" },
  { f: "ppt", label: "PPT" },
];
const EXPORT_LABEL: Record<ExtractFormat, string> = {
  pdf: "PDF로 추출 (인쇄)",
  csv: "CSV 다운로드",
  ppt: "PPTX 다운로드",
};

function Bar() {
  return (
    <span className="dotrow">
      <span className="pd" style={{ background: "#e0524d" }} />
      <span className="pd" style={{ background: "#e5a73c" }} />
      <span className="pd" style={{ background: "#52b85a" }} />
    </span>
  );
}

export function ExtractPreview() {
  const panel = useStore((s) => s.panel);
  const setExtractFmt = useStore((s) => s.setExtractFmt);
  if (panel.kind !== "extract") return null;
  const s = useStore.getState();
  const sel = selCtx(s);
  const fmt = panel.result.format;
  const spec = panel.result.spec;

  return (
    <>
      <div className="src-quote" style={{ background: "var(--info-bg)", color: "var(--info)" }}>
        "{panel.query}"
        {panel.fallback && <span className="live-badge">폴백</span>}
      </div>
      <div className="fmt-result-tabs">
        {FMTS.map((f) => (
          <button
            key={f.f}
            className={fmt === f.f ? "on" : ""}
            onClick={() => {
              setExtractFmt(f.f);
              extractAs(panel.query, f.f);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <p className="report-meta">
        클레임 {panel.usedClaimIds.length}건 기반 · {sel.usersById[s.curUserId].name} 권한
        {panel.model ? ` · ${panel.model}` : ""}
      </p>

      {fmt === "pdf" && <PdfView spec={spec as PdfSpec} />}
      {fmt === "csv" && <CsvView spec={spec as CsvSpec} />}
      {fmt === "ppt" && <PptView spec={spec as PptSpec} />}

      <div className="actions">
        <button className="btn-s btn-accent" onClick={() => doExport(fmt, spec)}>
          {EXPORT_LABEL[fmt]}
        </button>
      </div>
    </>
  );
}

function PdfView({ spec }: { spec: PdfSpec }) {
  const sel = selCtx(useStore.getState());
  return (
    <div className="preview-frame">
      <div className="preview-bar">
        <Bar />
        PDF 미리보기<span className="fn">{spec.title}.pdf</span>
      </div>
      <div className="doc">
        <h1>{spec.title}</h1>
        <div className="doc-meta">
          {spec.subtitle ?? "SECA 워크 보드"} · 섹션 {spec.sections.length}개
        </div>
        {spec.sections.map((sec, i) => (
          <div key={i}>
            <h2>
              <span className="nm">{i + 1}</span>
              {entityName(sel, sec.entityId)}
            </h2>
            <p>
              {sec.summary}
              <span className="sup">[{sec.claimIds.length}]</span>
            </p>
            <ul>
              {sec.bullets.map((b, j) => (
                <li key={j}>{b}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function CsvView({ spec }: { spec: CsvSpec }) {
  const colL = ["A", "B", "C", "D", "E", "F", "G", "H"];
  return (
    <div className="preview-frame">
      <div className="preview-bar">
        <Bar />
        CSV 미리보기<span className="fn">업무현황.csv</span>
      </div>
      <div className="xls-scroll">
        <table className="xls">
          <tbody>
            <tr>
              <td className="rownum"></td>
              {spec.columns.map((_, i) => (
                <td className="colhead" key={i}>
                  {colL[i]}
                </td>
              ))}
            </tr>
            <tr>
              <td className="rownum">1</td>
              {spec.columns.map((c, i) => (
                <th key={i}>{c}</th>
              ))}
            </tr>
            {spec.rows.map((r, i) => (
              <tr key={i}>
                <td className="rownum">{i + 2}</td>
                {r.cells.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PptView({ spec }: { spec: PptSpec }) {
  const sel = selCtx(useStore.getState());
  const chipLabel = (c: string) => sel.tracks[c]?.name ?? c;
  return (
    <div className="preview-frame">
      <div className="preview-bar">
        <Bar />
        PPT 미리보기<span className="fn">{spec.title}.pptx</span>
      </div>
      <div className="ppt-grid">
        <div className="slide title-slide">
          <div className="sn">1</div>
          <div className="stitle">{spec.title}</div>
          <div className="ssub">SECA</div>
        </div>
        {spec.slides.map((sl, i) => (
          <div className="slide" key={i}>
            <div className="sn">{i + 2}</div>
            <div className="stitle">{sl.title}</div>
            <div style={{ marginBottom: 6 }}>
              {sl.chips.map((c, j) => (
                <span className="schip" key={j}>
                  {chipLabel(c)}
                </span>
              ))}
            </div>
            {sl.bullets.map((b, j) => (
              <div className="sbul" key={j}>
                {b}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
