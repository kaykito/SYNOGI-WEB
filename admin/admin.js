// kalau ada yang gagal, tampilkan penyebabnya di layar (bukan halaman kosong)
addEventListener("error", (e) => {
  const b = document.getElementById("boot");
  if (b && !b.dataset.shown) {
    b.dataset.shown = 1;
    b.style.color = "#b3261e";
    b.textContent =
      "Galat: " +
      (e.message || "tidak diketahui") +
      " (" +
      (e.filename || "").split("/").pop() +
      ":" +
      e.lineno +
      ")";
  }
});
const $ = (id) => document.getElementById(id);
const num = new Intl.NumberFormat("id-ID");
let days = 30,
  products = [],
  editing = null;

async function api(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = r.status === 204 ? null : await r.json().catch(() => ({}));
  if (r.status === 401 && url !== "/api/admin/login") {
    show(false);
    throw new Error("Sesi berakhir, silakan masuk lagi");
  }
  if (!r.ok) throw new Error(data?.error || "Gagal (" + r.status + ")");
  return data;
}
function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.id);
  toast.id = setTimeout(() => t.classList.remove("show"), 2200);
}
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

function show(loggedIn) {
  $("boot").hidden = true;
  $("login").hidden = loggedIn;
  $("app").hidden = !loggedIn;
  if (loggedIn) {
    loadStats();
    loadProducts();
    loadPosts();
  } else $("pw").focus();
}

// ---------- login ----------
$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  $("loginMsg").textContent = "";
  try {
    await api("POST", "/api/admin/login", { password: $("pw").value });
    $("pw").value = "";
    show(true);
  } catch (err) {
    $("loginMsg").textContent = err.message;
  }
};
$("logout").onclick = async () => {
  await api("POST", "/api/admin/logout").catch(() => {});
  show(false);
};

// ---------- statistik ----------
document.querySelectorAll(".seg button").forEach((b) => {
  b.onclick = () => {
    days = Number(b.dataset.days);
    document
      .querySelectorAll(".seg button")
      .forEach((x) => x.setAttribute("aria-pressed", x === b));
    loadStats();
  };
});
async function loadStats() {
  let s;
  try {
    s = await api("GET", `/api/admin/stats?days=${days}`);
  } catch (e) {
    return toast(e.message);
  }
  const t = s.total;
  $("cards").replaceChildren(
    ...[
      [t.views, "Tampilan halaman"],
      [t.visitors, "Pengunjung unik"],
      [t.contact, "Sampai bagian Kontak"],
      [t.brief, "Brief dikirim"],
    ].map(([n, label]) =>
      el(
        "div",
        { className: "card" },
        el("b", { textContent: num.format(n) }),
        el("span", { textContent: label }),
      ),
    ),
  );
  drawChart(s.series);
  $("topPosts").replaceChildren(
    ...(s.topPosts.length
      ? s.topPosts.map((p) => {
          const bar = el("i");
          bar.style.width = (p.n / Math.max(1, s.topPosts[0].n)) * 100 + "%";
          return el(
            "li",
            {},
            el("span", { textContent: p.name }),
            el("div", {}, bar),
            el("em", { textContent: num.format(p.n) }),
          );
        })
      : [
          el("li", {
            className: "empty",
            textContent: "Belum ada artikel yang dibaca.",
          }),
        ]),
  );
  const max = Math.max(1, ...s.products.map((p) => p.n));
  $("topProducts").replaceChildren(
    ...(s.products.length
      ? s.products.map((p) => {
          const bar = el("i");
          bar.style.width = (p.n / max) * 100 + "%";
          return el(
            "li",
            {},
            el("span", { textContent: p.name }),
            el("div", {}, bar),
            el("em", { textContent: num.format(p.n) }),
          );
        })
      : [
          el("li", {
            className: "empty",
            textContent: "Belum ada yang membuka kartu produk.",
          }),
        ]),
  );
}
function drawChart(series) {
  const W = 900,
    H = 240,
    L = 36,
    B = 24,
    T = 10,
    ns = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs, text) => {
    const n = document.createElementNS(ns, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };
  const svg = $("chart");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.replaceChildren();
  const top = Math.max(4, ...series.map((d) => d.views));
  const step = Math.pow(10, Math.floor(Math.log10(top / 4)));
  const unit = [1, 2, 5, 10].map((k) => k * step).find((u) => top / u <= 5);
  const max = Math.ceil(top / unit) * unit;
  const y = (v) => T + (H - T - B) * (1 - v / max);
  for (let v = 0; v <= max; v += unit) {
    svg.append(
      mk("line", {
        x1: L,
        x2: W,
        y1: y(v),
        y2: y(v),
        stroke: "rgba(20,24,26,.12)",
      }),
    );
    svg.append(
      mk(
        "text",
        { x: L - 6, y: y(v) + 4, "text-anchor": "end" },
        num.format(v),
      ),
    );
  }
  const bw = (W - L) / series.length;
  series.forEach((d, i) => {
    const x = L + i * bw;
    const g = mk("g", {});
    g.append(
      mk(
        "title",
        {},
        `${d.day}: ${d.views} tampilan, ${d.visitors} pengunjung`,
      ),
    );
    const h = Math.max(0, y(0) - y(d.views));
    g.append(
      mk("rect", {
        x: x + bw * 0.12,
        y: y(d.views),
        width: bw * 0.76,
        height: h,
        rx: 2,
        class: "bar views",
      }),
    );
    const h2 = Math.max(0, y(0) - y(d.visitors));
    g.append(
      mk("rect", {
        x: x + bw * 0.3,
        y: y(d.visitors),
        width: bw * 0.4,
        height: h2,
        rx: 2,
        fill: "#0b7f73",
      }),
    );
    svg.append(g);
    if (i % Math.ceil(series.length / 8) === 0)
      svg.append(
        mk(
          "text",
          { x: x + bw / 2, y: H - 6, "text-anchor": "middle" },
          d.day.slice(5),
        ),
      );
  });
}

// ---------- produk ----------
async function loadProducts() {
  try {
    products = await api("GET", "/api/admin/products");
  } catch (e) {
    return toast(e.message);
  }
  const live = products.filter((p) => p.active);
  $("products").replaceChildren(
    ...(products.length
      ? products.map((p, i) => {
          const slot = live.indexOf(p);
          const tools = el("div", { className: "tools" });
          const b = (text, fn, cls = "") =>
            tools.append(
              el("button", {
                className: "btn " + cls,
                textContent: text,
                onclick: fn,
              }),
            );
          b("↑", () => move(p, "up"));
          b("↓", () => move(p, "down"));
          b(p.active ? "Sembunyikan" : "Tampilkan", () =>
            save(p, { ...p, active: !p.active }),
          );
          b("Ubah", () => openDialog(p));
          b("Hapus", () => remove(p), "danger");
          tools.children[0].disabled = i === 0;
          tools.children[1].disabled = i === products.length - 1;
          tools.children[0].ariaLabel = "Naikkan";
          tools.children[1].ariaLabel = "Turunkan";
          const title = el("div", { className: "name" }, p.name);
          if (slot >= 0 && slot < 2)
            title.append(
              el("span", { className: "tag mono", textContent: "satelit" }),
            );
          if (!p.active)
            title.append(
              el("span", { className: "tag mono", textContent: "tersembunyi" }),
            );
          return el(
            "li",
            { className: p.active ? "" : "off" },
            el(
              "div",
              {},
              title,
              el("div", {
                className: "desc",
                textContent: [p.descr, p.url].filter(Boolean).join(" · "),
              }),
            ),
            tools,
          );
        })
      : [el("li", { className: "empty", textContent: "Belum ada produk." })]),
  );
}
async function move(p, dir) {
  try {
    await api("POST", "/api/admin/products/move", { id: p.id, dir });
    loadProducts();
  } catch (e) {
    toast(e.message);
  }
}
async function save(p, data) {
  try {
    await api("PUT", `/api/admin/products/${p.id}`, data);
    toast("Tersimpan");
    loadProducts();
  } catch (e) {
    toast(e.message);
  }
}
async function remove(p) {
  if (!confirm(`Hapus "${p.name}" dari situs?`)) return;
  try {
    await api("DELETE", `/api/admin/products/${p.id}`);
    toast("Dihapus");
    loadProducts();
  } catch (e) {
    toast(e.message);
  }
}
const form = $("pForm");
function openDialog(p) {
  editing = p;
  $("dlgTitle").textContent = p ? "Ubah produk" : "Tambah produk";
  form.name.value = p?.name ?? "";
  form.descr.value = p?.descr ?? "";
  form.url.value = p?.url ?? "";
  form.active.checked = p ? !!p.active : true;
  $("pMsg").textContent = "";
  $("dlg").showModal();
  form.name.focus();
}
$("add").onclick = () => openDialog(null);
$("cancel").onclick = () => $("dlg").close();
form.onsubmit = async (e) => {
  e.preventDefault();
  const data = {
    name: form.name.value,
    descr: form.descr.value,
    url: form.url.value,
    active: form.active.checked,
  };
  try {
    if (editing) await api("PUT", `/api/admin/products/${editing.id}`, data);
    else await api("POST", "/api/admin/products", data);
    $("dlg").close();
    toast("Tersimpan");
    loadProducts();
  } catch (err) {
    $("pMsg").textContent = err.message;
  }
};

// ---------- artikel ----------
const pf = $("postForm");
let editingPost = null,
  slugTouched = false;
const fmt = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
async function loadPosts() {
  let list;
  try {
    list = await api("GET", "/api/admin/posts");
  } catch (e) {
    return toast(e.message);
  }
  $("posts").replaceChildren(
    ...(list.length
      ? list.map((p) => {
          const tools = el("div", { className: "tools" });
          tools.append(
            el("a", {
              className: "btn",
              textContent: "Lihat",
              href: "/blog/" + p.slug,
              target: "_blank",
              rel: "noopener",
            }),
            el("button", {
              className: "btn",
              textContent: "Ubah",
              onclick: () => openPost(p.id),
            }),
            el("button", {
              className: "btn danger",
              textContent: "Hapus",
              onclick: () => removePost(p),
            }),
          );
          const title = el("div", { className: "name" }, p.title);
          title.append(
            el("span", {
              className: "tag mono",
              textContent: p.status === "published" ? "terbit" : "draf",
            }),
          );
          const info = [
            p.status === "published"
              ? fmt(p.published_at)
              : "diubah " + fmt(p.updated_at),
            "/blog/" + p.slug,
          ];
          if (p.status === "published")
            info.push(num.format(p.views) + " dibaca");
          return el(
            "li",
            {},
            el(
              "div",
              {},
              title,
              el("div", { className: "desc", textContent: info.join(" · ") }),
            ),
            tools,
          );
        })
      : [el("li", { className: "empty", textContent: "Belum ada artikel." })]),
  );
}
const slugify = (t) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
function setTab(preview) {
  $("tabWrite").setAttribute("aria-pressed", !preview);
  $("tabPreview").setAttribute("aria-pressed", preview);
  $("postBody").hidden = preview;
  $("postPreview").hidden = !preview;
}
async function openPost(id) {
  let p = {
    title: "",
    slug: "",
    summary: "",
    cover: "",
    body: "",
    status: "draft",
  };
  if (id) {
    try {
      p = await api("GET", "/api/admin/posts/" + id);
    } catch (e) {
      return toast(e.message);
    }
  }
  editingPost = id || null;
  slugTouched = !!id;
  $("postTitle").textContent = id ? "Ubah artikel" : "Tulis artikel";
  for (const k of ["title", "slug", "summary", "cover", "body", "status"])
    pf[k].value = p[k];
  $("postMsg").textContent = "";
  setTab(false);
  $("postDlg").showModal();
  pf.title.focus();
}
$("addPost").onclick = () => openPost(null);
$("postCancel").onclick = () => $("postDlg").close();
pf.title.oninput = () => {
  if (!slugTouched) pf.slug.value = slugify(pf.title.value);
};
pf.slug.oninput = () => (slugTouched = true);
$("tabWrite").onclick = () => setTab(false);
$("tabPreview").onclick = async () => {
  setTab(true);
  try {
    $("postPreview").innerHTML =
      (await api("POST", "/api/admin/preview", { body: pf.body.value })).html ||
      "<p class='hint'>Belum ada isi.</p>";
  } catch (e) {
    $("postPreview").textContent = e.message;
  }
};
pf.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(
    ["title", "slug", "summary", "cover", "body", "status"].map((k) => [
      k,
      pf[k].value,
    ]),
  );
  try {
    if (editingPost) await api("PUT", "/api/admin/posts/" + editingPost, data);
    else await api("POST", "/api/admin/posts", data);
    $("postDlg").close();
    toast(data.status === "published" ? "Terbit" : "Draf tersimpan");
    loadPosts();
  } catch (err) {
    $("postMsg").textContent = err.message;
  }
};
async function removePost(p) {
  if (!confirm('Hapus artikel "' + p.title + '"? Ini tidak bisa dibatalkan.'))
    return;
  try {
    await api("DELETE", "/api/admin/posts/" + p.id);
    toast("Dihapus");
    loadPosts();
  } catch (e) {
    toast(e.message);
  }
}

api("GET", "/api/admin/me").then(
  () => show(true),
  () => show(false),
);
