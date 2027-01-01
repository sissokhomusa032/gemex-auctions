const html = (value: string | number) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Opens the rows as a plain landscape table and prints it (browser only).
export function printTable(title: string, headers: string[], rows: (string | number)[][]) {
  const tab = window.open("", "_blank");
  if (!tab) return;
  const cells = (tag: string, row: (string | number)[]) => `<tr>${row.map((v) => `<${tag}>${html(v)}</${tag}>`).join("")}</tr>`;
  tab.document.write(`<!doctype html><meta charset="utf-8"><title>${html(title)}</title>
    <style>@page{size:landscape}body{font:12px Arial,sans-serif}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd;padding:6px;text-align:left}th{background:#2f6f99;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>
    <h1>GemEx Auctions: ${html(title)}</h1><table><thead>${cells("th", headers)}</thead><tbody>${rows.map((row) => cells("td", row)).join("")}</tbody></table>`);
  tab.document.close();
  tab.focus();
  tab.print();
}
