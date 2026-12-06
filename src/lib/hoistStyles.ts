// style-hoist-v1: move <style> blocks that sit in <body> up into <head> (same order),
// so the page's first paint already has the new skin instead of flashing the old styles.
// Skips anything inside <script>, <template>, <noscript> and inline <svg>.
export function hoistBodyStyles(html: string): string {
  const headEnd = html.indexOf("</head>");
  if (headEnd < 0) return html;
  const open = /<(script|style|template|noscript|svg)\b[^>]*>/gi;
  open.lastIndex = headEnd;
  const styles: string[] = [];
  const cuts: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  while ((m = open.exec(html))) {
    const tag = m[1].toLowerCase();
    const close = html.toLowerCase().indexOf(`</${tag}>`, open.lastIndex);
    if (close < 0) break;
    const end = close + tag.length + 3;
    if (tag === "style") { styles.push(html.slice(m.index, end)); cuts.push([m.index, end]); }
    open.lastIndex = end;
  }
  if (!styles.length) return html;
  let out = "";
  let pos = 0;
  for (const [a, b] of cuts) { out += html.slice(pos, a); pos = b; }
  out += html.slice(pos);
  return out.replace("</head>", styles.join("\n") + "\n</head>");
}
