// Halaman blog publik: HTML dirender di server supaya terbaca mesin pencari dan pratinjau link.
const { markdown, esc } = require("./markdown");

const FONTS =
  "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&family=IBM+Plex+Mono:wght@400;500&display=swap";
const fmtDate = (iso) =>
  new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(iso));
const readMinutes = (body) =>
  Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));
const abs = (base, u) => (/^https?:\/\//.test(u) ? u : base + u);

function layout({
  base,
  path,
  title,
  desc,
  image,
  type,
  body,
  ld,
  banner = "",
}) {
  const url = base + path;
  const img = abs(base, image || "/assets/og.jpg");
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}" />
    <link rel="canonical" href="${esc(url)}" />
    <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
    <link rel="alternate" type="application/rss+xml" title="Blog Synogi" href="/blog/feed.xml" />
    <meta property="og:type" content="${type}" />
    <meta property="og:locale" content="id_ID" />
    <meta property="og:site_name" content="Synogi" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:image" content="${esc(img)}" />
    <meta name="twitter:card" content="summary_large_image" />
    ${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}
    <link href="${FONTS}" rel="stylesheet" media="print" onload="this.media = 'all'" />
    <noscript><link href="${FONTS}" rel="stylesheet" /></noscript>
    <link rel="stylesheet" href="/css/blog.css" />
  </head>
  <body>
    <header>
      <a class="brand" href="/">SYNOGI</a>
      <nav><a href="/blog/" class="mono">Blog</a><a href="/#s6" class="mono">Kontak</a></nav>
    </header>
    ${banner}
    ${body}
    <footer class="mono">
      <span>© Synogi · software house, Indonesia</span>
      <a href="/blog/feed.xml">RSS</a>
    </footer>
  </body>
</html>`;
}

function cta() {
  return `<aside class="cta">
    <h2>Punya masalah yang mau dibereskan?</h2>
    <p>Ceritakan singkat saja. Kami balas dengan gambaran langkah pertamanya.</p>
    <a class="btn" href="/#s6">Langsung ngobrol</a>
  </aside>`;
}

function renderIndex(base, posts) {
  const cards = posts.length
    ? posts
        .map(
          (p) => `<li>
        <a href="/blog/${esc(p.slug)}">
          ${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy" />` : ""}
          <time class="mono" datetime="${esc(p.published_at)}">${fmtDate(p.published_at)}</time>
          <h2>${esc(p.title)}</h2>
          <p>${esc(p.summary)}</p>
        </a>
      </li>`,
        )
        .join("")
    : `<li class="empty">Belum ada artikel. Tulisan pertama segera hadir.</li>`;
  return layout({
    base,
    path: "/blog/",
    title: "Blog · Synogi",
    desc: "Catatan Synogi tentang membangun web, aplikasi, dan sistem internal, dari sketsa sampai jalan.",
    type: "website",
    body: `<main class="wrap">
      <p class="no mono">BLOG</p>
      <h1>Catatan dari meja gambar.</h1>
      <p class="lead">Yang kami pelajari saat membangun software, ditulis apa adanya.</p>
      <ul class="posts">${cards}</ul>
    </main>`,
  });
}

function renderPost(base, p, preview) {
  const url = `${base}/blog/${p.slug}`;
  return layout({
    base,
    path: `/blog/${p.slug}`,
    title: `${p.title} · Synogi`,
    desc: p.summary || p.title,
    image: p.cover,
    type: "article",
    banner: preview
      ? `<p class="banner mono">Pratinjau draf: artikel ini belum terbit dan hanya terlihat olehmu.</p>`
      : "",
    ld: {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: p.title,
      description: p.summary,
      image: p.cover ? [abs(base, p.cover)] : undefined,
      datePublished: p.published_at || undefined,
      dateModified: p.updated_at,
      mainEntityOfPage: url,
      author: { "@type": "Organization", name: "Synogi" },
      publisher: { "@type": "Organization", name: "Synogi" },
    },
    body: `<main class="wrap">
      <article>
        <p class="no mono"><a class="back" href="/blog/">← Semua artikel</a></p>
        <h1>${esc(p.title)}</h1>
        <p class="meta mono">${p.published_at ? `<time datetime="${esc(p.published_at)}">${fmtDate(p.published_at)}</time> · ` : ""}${readMinutes(p.body)} menit baca</p>
        ${p.cover ? `<img class="cover" src="${esc(p.cover)}" alt="" />` : ""}
        <div class="prose">${markdown(p.body)}</div>
      </article>
      ${cta()}
    </main>`,
  });
}

function renderNotFound(base) {
  return layout({
    base,
    path: "/blog/",
    title: "Artikel tidak ditemukan · Synogi",
    desc: "Artikel tidak ditemukan.",
    type: "website",
    body: `<main class="wrap"><h1>Artikel tidak ditemukan.</h1><p class="lead"><a href="/blog/">Lihat semua artikel</a></p></main>`,
  });
}

const rfc822 = (iso) => new Date(iso).toUTCString();
function renderFeed(base, posts) {
  const items = posts
    .map(
      (p) => `<item>
<title>${esc(p.title)}</title>
<link>${base}/blog/${esc(p.slug)}</link>
<guid>${base}/blog/${esc(p.slug)}</guid>
<pubDate>${rfc822(p.published_at)}</pubDate>
<description>${esc(p.summary)}</description>
</item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Blog Synogi</title>
<link>${base}/blog/</link>
<description>Catatan Synogi tentang membangun software.</description>
<language>id</language>
${items}
</channel></rss>`;
}

function renderSitemap(base, posts) {
  const urls = [
    [`${base}/`, null],
    [`${base}/blog/`, null],
    ...posts.map((p) => [`${base}/blog/${p.slug}`, p.updated_at]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, m]) => `<url><loc>${esc(u)}</loc>${m ? `<lastmod>${m.slice(0, 10)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>`;
}

module.exports = {
  renderIndex,
  renderPost,
  renderNotFound,
  renderFeed,
  renderSitemap,
  markdown,
};
