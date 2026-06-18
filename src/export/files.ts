import PptxGenJS from "pptxgenjs";
import type { CsvSpec, PdfSpec, PptSpec } from "../../shared/types";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── CSV (실제 다운로드, Excel 한글 위해 BOM) ──
export function downloadCsv(spec: CsvSpec, filename = "업무현황.csv") {
  const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [spec.columns, ...spec.rows.map((r) => r.cells)].map((row) =>
    row.map(esc).join(","),
  );
  const blob = new Blob(["﻿" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  triggerDownload(blob, filename);
}

// ── PDF (인쇄 창 → 사용자가 'PDF로 저장', 한글 시스템 폰트 사용) ──
export function downloadPdf(spec: PdfSpec, nameOf: (id: string) => string) {
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return;
  const sections = spec.sections
    .map(
      (s, i) => `
      <h2><span class="nm">${i + 1}</span>${nameOf(s.entityId)}</h2>
      <p>${escapeHtml(s.summary)}<sup>[${s.claimIds.length}]</sup></p>
      <ul>${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`,
    )
    .join("");
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8">
  <title>${escapeHtml(spec.title)}</title>
  <style>
    *{box-sizing:border-box} body{font-family:-apple-system,"Noto Sans KR",sans-serif;color:#22211c;padding:40px 48px;line-height:1.6}
    h1{font-size:24px;margin:0 0 4px} .meta{color:#888;font-size:12px;border-bottom:2px solid #22211c;padding-bottom:10px;margin-bottom:18px}
    h2{font-size:15px;margin:18px 0 6px;display:flex;align-items:center;gap:8px}
    .nm{width:20px;height:20px;border-radius:5px;background:#22211c;color:#fff;font-size:11px;display:inline-flex;align-items:center;justify-content:center}
    p{margin:4px 0;font-size:13px} sup{color:#2563a8;font-size:9px;margin-left:2px}
    ul{margin:4px 0 10px 18px} li{font-size:12.5px;margin-bottom:3px}
    @media print{body{padding:24px 28px}}
  </style></head><body>
    <h1>${escapeHtml(spec.title)}</h1>
    <div class="meta">${escapeHtml(spec.subtitle ?? "SECA 워크 보드")} · 섹션 ${spec.sections.length}개</div>
    ${sections}
    <script>window.onload=()=>{setTimeout(()=>window.print(),300)}<\/script>
  </body></html>`);
  w.document.close();
}

// ── PPT (실제 .pptx 생성) ──
export function downloadPpt(spec: PptSpec) {
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "WIDE", width: 13.33, height: 7.5 });
  pptx.layout = "WIDE";

  const title = pptx.addSlide();
  title.background = { color: "6A5CF0" };
  title.addText(spec.title, {
    x: 0.7,
    y: 2.6,
    w: 12,
    h: 1.5,
    fontSize: 36,
    bold: true,
    color: "FFFFFF",
    fontFace: "Noto Sans KR",
  });
  title.addText("SECA 워크 보드", {
    x: 0.7,
    y: 4.1,
    w: 12,
    fontSize: 16,
    color: "E8E5FF",
    fontFace: "Noto Sans KR",
  });

  spec.slides.forEach((sl) => {
    const s = pptx.addSlide();
    s.addText(sl.title, {
      x: 0.6,
      y: 0.5,
      w: 12,
      h: 0.9,
      fontSize: 24,
      bold: true,
      color: "22211C",
      fontFace: "Noto Sans KR",
    });
    if (sl.chips.length) {
      s.addText(sl.chips.join("   ·   "), {
        x: 0.6,
        y: 1.4,
        w: 12,
        fontSize: 12,
        color: "6A5CF0",
        fontFace: "Noto Sans KR",
      });
    }
    s.addText(
      sl.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
      {
        x: 0.8,
        y: 2.0,
        w: 11.5,
        h: 4.8,
        fontSize: 16,
        color: "33322C",
        fontFace: "Noto Sans KR",
        lineSpacingMultiple: 1.3,
      },
    );
  });

  pptx.writeFile({ fileName: `${spec.title}.pptx` });
}

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
