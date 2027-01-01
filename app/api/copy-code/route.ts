// Opened from the copy icon in code emails. The code stays after "#", so the server never receives it.
const words = {
  en: ["Your code", "Copy code", "Copied", "Press and hold the code to copy it."],
  sw: ["Namba yako", "Nakili namba", "Imenakiliwa", "Bonyeza na ushikilie namba ili kuinakili."],
  zh: ["您的验证码", "复制验证码", "已复制", "请长按验证码进行复制。"],
};

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("lang");
  const lang = asked === "sw" || asked === "zh" ? asked : "en";
  const [heading, copy, done, manual] = words[lang];
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${copy}</title>
<body style="margin:0;padding:48px 20px;text-align:center;font-family:Arial,sans-serif;color:#1f3a4d;background:#f2f7fa">
<h1 style="font-size:22px">${heading}</h1>
<p id="code" style="font-size:40px;font-weight:bold;letter-spacing:8px;user-select:all"></p>
<button id="copy" style="font-size:16px;padding:14px 28px;border:0;border-radius:6px;background:#2f6f99;color:#fff">&#128203; ${copy}</button>
<p id="note" role="status"></p>
<script>
const code = /^#\\d{6}$/.test(location.hash) ? location.hash.slice(1) : "";
document.getElementById("code").textContent = code;
document.getElementById("copy").onclick = async () => {
  const note = document.getElementById("note");
  try { await navigator.clipboard.writeText(code); note.textContent = "${done}"; }
  catch { note.textContent = "${manual}"; }
};
</script>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
