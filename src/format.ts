export function fmtDate(t: number): string {
  const d = new Date(t);
  return d.getMonth() + 1 + "/" + d.getDate();
}
export function fmtAgo(t: number): string {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return m + "분 전";
  if (m < 1440) return Math.round(m / 60) + "시간 전";
  return Math.round(m / 1440) + "일 전";
}
export function fmtTime(t: number): string {
  return new Date(t).toLocaleTimeString("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}
