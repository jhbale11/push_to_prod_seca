import { useState } from "react";

function ext(name: string): string {
  return (name.split(".").pop() || "").toLowerCase();
}

function parseCsv(text: string): string[][] {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const cells: string[] = [];
      let cur = "";
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (q && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else q = !q;
        } else if (ch === "," && !q) {
          cells.push(cur);
          cur = "";
        } else cur += ch;
      }
      cells.push(cur);
      return cells;
    });
}

function CsvBody({ text }: { text: string }) {
  const rows = parseCsv(text);
  if (!rows.length) return null;
  const [head, ...body] = rows;
  return (
    <div className="xls-scroll" style={{ maxHeight: 320 }}>
      <table className="xls">
        <tbody>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
          {body.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmlBody({ text }: { text: string }) {
  const sep = text.search(/\r?\n\r?\n/);
  const head = sep >= 0 ? text.slice(0, sep) : text;
  const body = sep >= 0 ? text.slice(sep).trim() : "";
  const headers = head.split(/\r?\n/).filter((l) => /^[A-Za-z-]+:/.test(l));
  return (
    <div className="doc-pre">
      <div className="eml-head">
        {headers.map((h, i) => {
          const k = h.slice(0, h.indexOf(":"));
          const v = h.slice(h.indexOf(":") + 1).trim();
          return (
            <div key={i}>
              <span className="eml-k">{k}</span> {v}
            </div>
          );
        })}
      </div>
      <div style={{ whiteSpace: "pre-wrap" }}>{body}</div>
    </div>
  );
}

export function DocPreview({
  name,
  text,
  collapsible,
}: {
  name: string;
  text: string;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const e = ext(name);
  const body =
    e === "csv" ? (
      <CsvBody text={text} />
    ) : e === "eml" ? (
      <EmlBody text={text} />
    ) : (
      <div className="doc-pre" style={{ whiteSpace: "pre-wrap" }}>
        {text}
      </div>
    );

  return (
    <div style={{ marginTop: 6 }}>
      {collapsible && (
        <div className="ctx-toggle" onClick={() => setOpen(!open)}>
          {open ? "▾" : "▸"} 원문 보기 · {name}
        </div>
      )}
      {open && (
        <div className="preview-frame">
          <div className="preview-bar">
            <span className="dotrow">
              <span className="pd" style={{ background: "#e0524d" }} />
              <span className="pd" style={{ background: "#e5a73c" }} />
              <span className="pd" style={{ background: "#52b85a" }} />
            </span>
            원문
            <span className="fn">{name}</span>
          </div>
          {body}
        </div>
      )}
    </div>
  );
}
