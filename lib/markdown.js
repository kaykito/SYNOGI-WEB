// Markdown kecil dan aman: semua teks di-escape dulu, hanya sintaks di bawah yang jadi HTML.
// Didukung: # judul, **tebal**, *miring*, `kode`, ``` blok kode, [tautan](url), ![gambar](url),
// daftar (- / 1.), kutipan (>), garis (---). Tautan dan gambar hanya http(s) atau alamat internal.
const esc = (s) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// url sudah ter-escape di sini; tolak skema selain http(s) dan "//host"
const safeUrl = (u) => {
  const raw = u.replace(/&amp;/g, "&");
  return /^https?:\/\//i.test(raw) || /^\/(?!\/)/.test(raw) ? u : null;
};

function inline(text) {
  const codes = [];
  let s = esc(text).replace(/`([^`\n]+)`/g, (_, c) => {
    codes.push(`<code>${c}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) => {
      const u = safeUrl(url);
      return u ? `<img src="${u}" alt="${alt}" loading="lazy" />` : m;
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
      const u = safeUrl(url);
      return u ? `<a href="${u}" rel="noopener">${label}</a>` : m;
    })
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,;:!?])/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[i]);
}

function markdown(src) {
  const lines = String(src).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const startsBlock = (l) =>
    /^(#{1,3}\s|```|>\s?|[-*]\s|\d+\.\s|---+\s*$)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (/^```/.test(line)) {
      const code = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
    } else if (/^#{1,3}\s/.test(line)) {
      const [, hashes, text] = line.match(/^(#{1,3})\s+(.*)$/);
      const level = hashes.length + 1; // h1 dipakai untuk judul artikel
      out.push(`<h${level}>${inline(text.trim())}</h${level}>`);
      i++;
    } else if (/^---+\s*$/.test(line)) {
      out.push("<hr />");
      i++;
    } else if (/^>\s?/.test(line)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i]))
        q.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${inline(q.join(" "))}</blockquote>`);
    } else if (/^([-*]|\d+\.)\s/.test(line)) {
      const ordered = /^\d+\./.test(line);
      const re = ordered ? /^\d+\.\s+/ : /^[-*]\s+/;
      const items = [];
      while (i < lines.length && re.test(lines[i]))
        items.push(`<li>${inline(lines[i++].replace(re, ""))}</li>`);
      out.push(
        `<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`,
      );
    } else {
      const p = [];
      while (i < lines.length && lines[i].trim() && !startsBlock(lines[i]))
        p.push(lines[i++].trim());
      out.push(`<p>${inline(p.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}

module.exports = { markdown, esc };
