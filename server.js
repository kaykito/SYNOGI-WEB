// Server situs Synogi: file statis + API kecil (produk, statistik) + login admin.
// Tanpa paket tambahan: pakai node:sqlite bawaan Node 22.5+.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");
const blog = require("./lib/blog");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const SESSION_MS = 12 * 3600e3;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
};
// hanya ini yang boleh diambil lewat web; server.js, data/ dan file lain tertutup
const PUBLIC = ["/index.html", "/css/", "/js/", "/assets/", "/admin/"];

// ---------- database ----------
fs.mkdirSync(DATA, { recursive: true });
const db = new DatabaseSync(path.join(DATA, "synogi.db"));
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    descr TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    pos INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    cover TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    published_at TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS views (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS visitors (day TEXT, vid TEXT, PRIMARY KEY (day, vid));
  CREATE TABLE IF NOT EXISTS events (
    day TEXT, kind TEXT, name TEXT, n INTEGER NOT NULL,
    PRIMARY KEY (day, kind, name)
  );
`);
if (!db.prepare("SELECT 1 FROM products LIMIT 1").get()) {
  const ins = db.prepare(
    "INSERT INTO products (name, descr, url, pos) VALUES (?, ?, '', ?)",
  );
  ins.run("Unapos", "Sistem kasir (POS) multi-tenant", 1);
  ins.run("Dantal", "Platform Earned Wage Access berbasis koperasi", 2);
}
// hari menurut WIB
const today = () =>
  new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

// ---------- kata sandi admin ----------
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64);
let adminSalt, adminHash;
{
  const file = path.join(DATA, "admin.json");
  if (process.env.ADMIN_PASSWORD) {
    adminSalt = crypto.randomBytes(16);
    adminHash = hashPw(process.env.ADMIN_PASSWORD, adminSalt);
  } else {
    let cfg;
    try {
      cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      const pw = crypto.randomBytes(9).toString("base64url");
      const salt = crypto.randomBytes(16);
      cfg = {
        salt: salt.toString("hex"),
        hash: hashPw(pw, salt).toString("hex"),
      };
      fs.writeFileSync(file, JSON.stringify(cfg));
      console.log(
        `\nKata sandi admin dibuat (tampil sekali ini saja): ${pw}\n`,
      );
    }
    adminSalt = Buffer.from(cfg.salt, "hex");
    adminHash = Buffer.from(cfg.hash, "hex");
  }
}
const checkPw = (pw) =>
  crypto.timingSafeEqual(hashPw(String(pw), adminSalt), adminHash);

// ---------- sesi & pembatas laju ----------
const sessions = new Map();
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) if (v < now) sessions.delete(k);
  for (const [k, v] of hits) if (!v.some((t) => now - t < 60e3)) hits.delete(k);
}, 60e3).unref();

const clientIp = (req) => {
  const ip = req.socket.remoteAddress || "";
  // di belakang tunnel semua permintaan datang dari localhost
  return /^(::1|127\.|::ffff:127\.)/.test(ip)
    ? req.headers["cf-connecting-ip"] || ip
    : ip;
};
const cookie = (req, name) =>
  (req.headers.cookie || "")
    .split(/;\s*/)
    .map((c) => c.split("="))
    .find(([k]) => k === name)?.[1];
const authed = (req) => {
  const exp = sessions.get(cookie(req, "sid"));
  return !!exp && exp > Date.now();
};

// ---------- util ----------
function send(res, code, body, headers = {}) {
  const json = typeof body === "object" && !Buffer.isBuffer(body);
  res.writeHead(code, {
    "Content-Type": json ? "application/json; charset=utf-8" : "text/plain",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(json ? JSON.stringify(body) : body);
}
function readJson(req, max = 8192) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json/.test(req.headers["content-type"] || ""))
      return reject(Object.assign(new Error("Harus JSON"), { code: 415 }));
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > max) {
        req.destroy();
        reject(Object.assign(new Error("Terlalu besar"), { code: 413 }));
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}"));
      } catch {
        reject(Object.assign(new Error("JSON rusak"), { code: 400 }));
      }
    });
  });
}
function cleanProduct(b) {
  const name = String(b.name ?? "").trim(),
    descr = String(b.descr ?? "").trim(),
    url = String(b.url ?? "").trim();
  if (!name || name.length > 40)
    throw bad("Nama wajib diisi (maks. 40 karakter)");
  if (descr.length > 160) throw bad("Deskripsi maks. 160 karakter");
  if (url) {
    let u;
    try {
      u = new URL(url);
    } catch {
      throw bad("Tautan tidak valid");
    }
    if (!/^https?:$/.test(u.protocol) || url.length > 200)
      throw bad("Tautan harus http(s) dan maks. 200 karakter");
  }
  return {
    name,
    descr,
    url,
    active: b.active === false || b.active === 0 ? 0 : 1,
  };
}
function cleanPost(b) {
  const slug = String(b.slug ?? "")
      .trim()
      .toLowerCase(),
    title = String(b.title ?? "").trim(),
    summary = String(b.summary ?? "").trim(),
    cover = String(b.cover ?? "").trim(),
    body = String(b.body ?? ""),
    status = b.status === "published" ? "published" : "draft";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80)
    throw bad(
      "Alamat (slug) hanya huruf kecil, angka, dan tanda hubung, maks. 80 karakter",
    );
  if (!title || title.length > 120)
    throw bad("Judul wajib diisi (maks. 120 karakter)");
  if (summary.length > 200) throw bad("Ringkasan maks. 200 karakter");
  if (cover && (!/^(https?:\/\/|\/(?!\/))/i.test(cover) || cover.length > 300))
    throw bad("Gambar sampul harus link http(s) atau alamat yang diawali /");
  if (body.length > 60000) throw bad("Isi artikel terlalu panjang");
  if (status === "published" && !body.trim())
    throw bad("Isi artikel masih kosong");
  return { slug, title, summary, cover, body, status };
}
const bad = (m) => Object.assign(new Error(m), { code: 400 });

// ---------- API ----------
async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  const mutating = req.method !== "GET";
  const origin = req.headers.origin;
  if (mutating && origin && new URL(origin).host !== req.headers.host)
    return send(res, 403, { error: "Asal permintaan ditolak" });

  // --- publik ---
  if (route === "GET /api/products") {
    const rows = db
      .prepare(
        "SELECT name, descr, url FROM products WHERE active = 1 ORDER BY pos, id",
      )
      .all();
    return send(res, 200, rows);
  }
  if (route === "POST /api/hit" || route === "POST /api/event") {
    if (limited("pub:" + clientIp(req), 90, 60e3))
      return send(res, 429, { error: "Terlalu cepat" });
    const b = await readJson(req);
    const day = today();
    if (route === "POST /api/hit") {
      db.prepare(
        "INSERT INTO views (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1",
      ).run(day);
      if (/^[a-z0-9-]{8,40}$/.test(String(b.vid)))
        db.prepare(
          "INSERT OR IGNORE INTO visitors (day, vid) VALUES (?, ?)",
        ).run(day, b.vid);
    } else {
      const kind = String(b.kind);
      let name = "";
      if (kind === "product") {
        const p = db
          .prepare("SELECT name FROM products WHERE name = ?")
          .get(String(b.name));
        if (!p) return send(res, 204, "");
        name = p.name;
      } else if (kind !== "brief" && kind !== "contact")
        return send(res, 400, { error: "Jenis tidak dikenal" });
      db.prepare(
        "INSERT INTO events (day, kind, name, n) VALUES (?, ?, ?, 1) ON CONFLICT(day, kind, name) DO UPDATE SET n = n + 1",
      ).run(day, kind, name);
    }
    return send(res, 204, "");
  }

  // --- login ---
  if (route === "POST /api/admin/login") {
    const ip = clientIp(req);
    if (limited("login:" + ip, 5, 60e3))
      return send(res, 429, {
        error: "Terlalu banyak percobaan, tunggu semenit",
      });
    const b = await readJson(req);
    if (!checkPw(b.password ?? ""))
      return send(res, 401, { error: "Kata sandi salah" });
    const sid = crypto.randomBytes(32).toString("base64url");
    sessions.set(sid, Date.now() + SESSION_MS);
    const secure =
      req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    return send(
      res,
      200,
      { ok: true },
      {
        "Set-Cookie": `sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`,
      },
    );
  }
  if (route === "POST /api/admin/logout") {
    sessions.delete(cookie(req, "sid"));
    return send(
      res,
      200,
      { ok: true },
      { "Set-Cookie": "sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" },
    );
  }

  // --- admin (wajib login) ---
  if (!url.pathname.startsWith("/api/admin/"))
    return send(res, 404, { error: "Tidak ada" });
  if (!authed(req)) return send(res, 401, { error: "Belum login" });

  if (route === "GET /api/admin/me") return send(res, 200, { ok: true });

  if (route === "GET /api/admin/products")
    return send(
      res,
      200,
      db
        .prepare(
          "SELECT id, name, descr, url, active FROM products ORDER BY pos, id",
        )
        .all(),
    );

  if (route === "POST /api/admin/products") {
    const p = cleanProduct(await readJson(req));
    const pos = db
      .prepare("SELECT COALESCE(MAX(pos), 0) + 1 AS n FROM products")
      .get().n;
    const r = db
      .prepare(
        "INSERT INTO products (name, descr, url, pos, active) VALUES (?, ?, ?, ?, ?)",
      )
      .run(p.name, p.descr, p.url, pos, p.active);
    return send(res, 201, { id: Number(r.lastInsertRowid) });
  }

  if (route === "POST /api/admin/products/move") {
    const { id, dir } = await readJson(req);
    const rows = db
      .prepare("SELECT id FROM products ORDER BY pos, id")
      .all()
      .map((r) => r.id);
    const i = rows.indexOf(Number(id)),
      j = i + (dir === "up" ? -1 : 1);
    if (i < 0 || j < 0 || j >= rows.length) return send(res, 200, { ok: true });
    [rows[i], rows[j]] = [rows[j], rows[i]];
    const upd = db.prepare("UPDATE products SET pos = ? WHERE id = ?");
    rows.forEach((rid, k) => upd.run(k + 1, rid));
    return send(res, 200, { ok: true });
  }

  const m = url.pathname.match(/^\/api\/admin\/products\/(\d+)$/);
  if (m && req.method === "PUT") {
    const p = cleanProduct(await readJson(req));
    const r = db
      .prepare(
        "UPDATE products SET name = ?, descr = ?, url = ?, active = ? WHERE id = ?",
      )
      .run(p.name, p.descr, p.url, p.active, Number(m[1]));
    return send(
      res,
      r.changes ? 200 : 404,
      r.changes ? { ok: true } : { error: "Tidak ada" },
    );
  }
  if (m && req.method === "DELETE") {
    const r = db.prepare("DELETE FROM products WHERE id = ?").run(Number(m[1]));
    return send(
      res,
      r.changes ? 200 : 404,
      r.changes ? { ok: true } : { error: "Tidak ada" },
    );
  }

  if (route === "GET /api/admin/posts")
    return send(
      res,
      200,
      db
        .prepare(
          `SELECT p.id, p.slug, p.title, p.status, p.published_at, p.updated_at,
            COALESCE((SELECT SUM(n) FROM events WHERE kind = 'post' AND name = p.slug), 0) AS views
           FROM posts p ORDER BY COALESCE(p.published_at, p.updated_at) DESC`,
        )
        .all(),
    );
  if (route === "POST /api/admin/preview")
    return send(res, 200, {
      html: blog.markdown(
        String((await readJson(req, 70000)).body ?? "").slice(0, 60000),
      ),
    });
  if (route === "POST /api/admin/posts") {
    const p = cleanPost(await readJson(req, 70000));
    const now = new Date().toISOString();
    try {
      const r = db
        .prepare(
          "INSERT INTO posts (slug, title, summary, cover, body, status, published_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          p.slug,
          p.title,
          p.summary,
          p.cover,
          p.body,
          p.status,
          p.status === "published" ? now : null,
          now,
        );
      return send(res, 201, { id: Number(r.lastInsertRowid) });
    } catch (e) {
      if (/UNIQUE/.test(e.message))
        throw Object.assign(new Error("Alamat (slug) itu sudah dipakai"), {
          code: 409,
        });
      throw e;
    }
  }
  const pm = url.pathname.match(/^\/api\/admin\/posts\/(\d+)$/);
  if (pm && req.method === "GET") {
    const row = db
      .prepare("SELECT * FROM posts WHERE id = ?")
      .get(Number(pm[1]));
    return row ? send(res, 200, row) : send(res, 404, { error: "Tidak ada" });
  }
  if (pm && req.method === "PUT") {
    const p = cleanPost(await readJson(req, 70000));
    const old = db
      .prepare("SELECT slug, published_at FROM posts WHERE id = ?")
      .get(Number(pm[1]));
    if (!old) return send(res, 404, { error: "Tidak ada" });
    const now = new Date().toISOString();
    try {
      db.prepare(
        "UPDATE posts SET slug = ?, title = ?, summary = ?, cover = ?, body = ?, status = ?, published_at = ?, updated_at = ? WHERE id = ?",
      ).run(
        p.slug,
        p.title,
        p.summary,
        p.cover,
        p.body,
        p.status,
        old.published_at || (p.status === "published" ? now : null),
        now,
        Number(pm[1]),
      );
    } catch (e) {
      if (/UNIQUE/.test(e.message))
        throw Object.assign(new Error("Alamat (slug) itu sudah dipakai"), {
          code: 409,
        });
      throw e;
    }
    if (old.slug !== p.slug)
      db.prepare(
        "UPDATE events SET name = ? WHERE kind = 'post' AND name = ?",
      ).run(p.slug, old.slug);
    return send(res, 200, { ok: true });
  }
  if (pm && req.method === "DELETE") {
    const old = db
      .prepare("SELECT slug FROM posts WHERE id = ?")
      .get(Number(pm[1]));
    if (!old) return send(res, 404, { error: "Tidak ada" });
    db.prepare("DELETE FROM posts WHERE id = ?").run(Number(pm[1]));
    db.prepare("DELETE FROM events WHERE kind = 'post' AND name = ?").run(
      old.slug,
    );
    return send(res, 200, { ok: true });
  }

  if (route === "GET /api/admin/stats") {
    const days = Math.min(
      90,
      Math.max(7, Number(url.searchParams.get("days")) || 30),
    );
    const from = new Date(Date.now() + 7 * 3600e3 - (days - 1) * 86400e3)
      .toISOString()
      .slice(0, 10);
    const views = Object.fromEntries(
      db
        .prepare("SELECT day, n FROM views WHERE day >= ?")
        .all(from)
        .map((r) => [r.day, r.n]),
    );
    const vis = Object.fromEntries(
      db
        .prepare(
          "SELECT day, COUNT(*) AS n FROM visitors WHERE day >= ? GROUP BY day",
        )
        .all(from)
        .map((r) => [r.day, r.n]),
    );
    const ev = (kind) =>
      Object.fromEntries(
        db
          .prepare(
            "SELECT day, SUM(n) AS n FROM events WHERE kind = ? AND day >= ? GROUP BY day",
          )
          .all(kind, from)
          .map((r) => [r.day, r.n]),
      );
    const brief = ev("brief"),
      contact = ev("contact");
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() + 7 * 3600e3 - i * 86400e3)
        .toISOString()
        .slice(0, 10);
      series.push({
        day: d,
        views: views[d] || 0,
        visitors: vis[d] || 0,
        brief: brief[d] || 0,
        contact: contact[d] || 0,
      });
    }
    const sum = (k) => series.reduce((a, s) => a + s[k], 0);
    const uniq = db
      .prepare("SELECT COUNT(DISTINCT vid) AS n FROM visitors WHERE day >= ?")
      .get(from).n;
    const products = db
      .prepare(
        "SELECT name, SUM(n) AS n FROM events WHERE kind = 'product' AND day >= ? GROUP BY name ORDER BY n DESC",
      )
      .all(from);
    const topPosts = db
      .prepare(
        "SELECT p.title AS name, SUM(e.n) AS n FROM events e JOIN posts p ON p.slug = e.name WHERE e.kind = 'post' AND e.day >= ? GROUP BY e.name ORDER BY n DESC LIMIT 10",
      )
      .all(from);
    return send(res, 200, {
      days,
      series,
      topPosts,
      total: {
        views: sum("views"),
        visitors: uniq,
        brief: sum("brief"),
        contact: sum("contact"),
      },
      products,
    });
  }
  return send(res, 404, { error: "Tidak ada" });
}

// ---------- blog publik ----------
function siteBase(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const host = /^[a-z0-9.-]+(:\d+)?$/i.test(req.headers.host || "")
    ? req.headers.host
    : "localhost:" + PORT;
  return `${req.headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${host}`;
}
const publishedPosts = () =>
  db
    .prepare(
      "SELECT slug, title, summary, cover, published_at, updated_at FROM posts WHERE status = 'published' ORDER BY published_at DESC",
    )
    .all();
function html(res, code, body, type = "text/html; charset=utf-8") {
  res.writeHead(code, {
    "Content-Type": type,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
  });
  res.end(body);
}
function servePage(req, res, url) {
  const p = url.pathname;
  const base = siteBase(req);
  if (p === "/blog") {
    res.writeHead(301, { Location: "/blog/" });
    return res.end();
  }
  if (p === "/blog/")
    return html(res, 200, blog.renderIndex(base, publishedPosts()));
  if (p === "/blog/feed.xml")
    return html(
      res,
      200,
      blog.renderFeed(base, publishedPosts().slice(0, 20)),
      "application/rss+xml; charset=utf-8",
    );
  if (p === "/sitemap.xml")
    return html(
      res,
      200,
      blog.renderSitemap(base, publishedPosts()),
      "application/xml; charset=utf-8",
    );
  if (p === "/robots.txt")
    return html(
      res,
      200,
      `User-agent: *\nDisallow: /admin/\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`,
      "text/plain; charset=utf-8",
    );
  const m = p.match(/^\/blog\/([a-z0-9-]{1,80})\/?$/);
  const post = m && db.prepare("SELECT * FROM posts WHERE slug = ?").get(m[1]);
  const preview = post && post.status !== "published";
  if (!post || (preview && !authed(req)))
    return html(res, 404, blog.renderNotFound(base));
  if (!preview && req.method === "GET")
    db.prepare(
      "INSERT INTO events (day, kind, name, n) VALUES (?, 'post', ?, 1) ON CONFLICT(day, kind, name) DO UPDATE SET n = n + 1",
    ).run(today(), post.slug);
  return html(res, 200, blog.renderPost(base, post, preview));
}
const isPage = (p) =>
  p === "/blog" ||
  p.startsWith("/blog/") ||
  p === "/sitemap.xml" ||
  p === "/robots.txt";

// ---------- file statis ----------
function serveFile(req, res, url) {
  let p;
  try {
    p = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, "Bad request");
  }
  if (p === "/") p = "/index.html";
  // tanpa garis miring penutup, tautan relatif (admin.css, admin.js) akan salah alamat
  if (p === "/admin") {
    res.writeHead(301, { Location: "/admin/" });
    return res.end();
  }
  if (p === "/admin/") p = "/admin/index.html";
  const filePath = path.resolve(ROOT, "." + p);
  if (
    !filePath.startsWith(ROOT + path.sep) ||
    !PUBLIC.some((x) => (x.endsWith("/") ? p.startsWith(x) : p === x))
  )
    return send(res, 404, "404 Not Found: " + p);
  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, "404 Not Found: " + p);
    const headers = {
      "Content-Type":
        MIME[path.extname(filePath).toLowerCase()] ||
        "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    };
    if (p.startsWith("/admin/")) {
      headers["Cache-Control"] = "no-store";
      headers["X-Frame-Options"] = "DENY";
      headers["X-Robots-Tag"] = "noindex";
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    try {
      if (url.pathname.startsWith("/api/")) await api(req, res, url);
      else if (
        (req.method === "GET" || req.method === "HEAD") &&
        isPage(url.pathname)
      )
        servePage(req, res, url);
      else if (req.method === "GET" || req.method === "HEAD")
        serveFile(req, res, url);
      else send(res, 405, "Method Not Allowed");
    } catch (e) {
      if (!res.headersSent)
        send(res, e.code >= 400 && e.code < 500 ? e.code : 500, {
          error: e.code ? e.message : "Kesalahan server",
        });
      if (!e.code) console.error(e);
    }
  })
  .listen(PORT, () => {
    console.log(
      `Server jalan di http://localhost:${PORT}  ·  admin: http://localhost:${PORT}/admin/`,
    );
  });
