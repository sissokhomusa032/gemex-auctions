// The ONE place for the header, footer, colours and buttons of every email.
// Change it here and all emails change.

export const NAVY = "#1f3a4d", BLUE = "#2f6f99", DEEP = "#001e30", MUTED = "#4f6272", LINE = "#dbe7ee", TINT = "#f2f7fa", RED = "#b3261e";
export const SERIF = "Marcellus,Georgia,'Times New Roman','Songti SC',serif";
export const SANS = "Manrope,Arial,Helvetica,'PingFang SC','Microsoft YaHei',sans-serif";

export const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const button = (url: string, text: string, color: string = NAVY) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td align="center" bgcolor="${color}" style="background:${color};border-radius:3px;padding:15px 34px">` +
  `<a href="${escape(url)}" style="font:bold 15px/1.2 ${SANS};color:#ffffff;text-decoration:none;display:inline-block">${escape(text)}</a></td></tr></table>`;

const header = (base: string) =>
  `<tr><td class="pad" style="padding:22px 40px;border-bottom:1px solid ${LINE}">` +
  `<img src="${escape(base)}/api/brand/logo" width="111" height="48" alt="GemEx Auctions" style="display:block;border:0;font:bold 20px ${SANS};color:${NAVY}"></td></tr>`;

type Foot = { base: string; lang: string; why: string; stopUrl?: string; stopLabel?: string };

const footer = ({ base, lang, why, stopUrl, stopLabel }: Foot) =>
  `<tr><td class="pad" bgcolor="${TINT}" style="background:${TINT};border-top:1px solid ${LINE};padding:24px 40px;font:12px/1.7 ${SANS};color:${MUTED}">` +
  `<a href="${escape(`${base}/${lang}`)}" style="color:${NAVY};font-weight:bold;text-decoration:none">GemEx Auctions</a><br>${escape(why)}` +
  (stopUrl ? `<br><a href="${escape(stopUrl)}" style="color:${BLUE};text-decoration:underline">${escape(stopLabel ?? "")}</a>` : "") + `</td></tr>`;

// content is a list of <tr> rows placed between the header and the footer.
export function layout(input: Foot & { subject: string; preheader: string; content: string }) {
  return `<!doctype html><html lang="${input.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${escape(input.subject)}</title>` +
    `<style>@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:22px!important;padding-right:22px!important}.title{font-size:26px!important}}</style>` +
    `<!--[if mso]><style>table,td,p,a,strong{font-family:Arial,sans-serif!important}h1,h2,.title{font-family:Georgia,serif!important}</style><![endif]--></head>` +
    `<body style="margin:0;padding:0;background:#e9eef1"><div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(input.preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td align="center" style="padding:24px 10px">` +
    `<!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->` +
    `<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-collapse:collapse;text-align:left">` +
    header(input.base) + input.content + `<tr><td height="36" style="font-size:0;line-height:0">&nbsp;</td></tr>` + footer(input) +
    `</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
}
