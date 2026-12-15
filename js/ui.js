addEventListener(
  "error",
  () => {
    if (!window.ready) document.getElementById("err").style.display = "grid";
  },
  true,
);
// statistik ringan (tanpa cookie) dan daftar produk dari server; jika server tidak punya API, isi HTML bawaan dipakai
const vid = (() => {
  try {
    return (localStorage.vid ||= crypto.randomUUID());
  } catch {
    return "";
  }
})();
const post = (url, body) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
window.track = (kind, name) => post("/api/event", { kind, name });
post("/api/hit", { vid });
window.productsP = fetch("/api/products")
  .then((r) => (r.ok ? r.json() : null))
  .then((list) => {
    if (!Array.isArray(list) || !list.length) return null;
    const dl = document.querySelector(".works dl");
    dl.replaceChildren(
      ...list.map((p) => {
        const row = document.createElement("div"),
          dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = p.name;
        dd.textContent = p.descr;
        row.append(dt, dd);
        return row;
      }),
    );
    return list;
  })
  .catch(() => null);
// UI dan suara
const ui = document.getElementById("ui");
let hideT;
function wake() {
  ui.classList.remove("hide");
  clearTimeout(hideT);
  hideT = setTimeout(() => ui.classList.add("hide"), 3000);
}
["pointermove", "pointerdown", "keydown", "focusin"].forEach((e) =>
  addEventListener(e, wake),
);
wake();
let ac,
  gain,
  on = false;
const snd = document.getElementById("snd"),
  vol = document.getElementById("vol"),
  fs = document.getElementById("fs");
const level = () => (on ? (vol.value / 100) * 0.5 : 0);
snd.textContent = "Suara: mati";
fs.textContent = "Layar penuh";

// musik latar: dua trek di-crossfade mengikuti posisi scroll,
// "Vast Contemplative" di tahap sketsa-uji, "Deep Space Reverie" di tahap rilis-orbit
const ease = (x) => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};
function scrollFrac() {
  const max = document.body.scrollHeight - innerHeight;
  return max > 0 ? scrollY / max : 0;
}
let gA, gB;
function updateMix() {
  if (!ac) return;
  const w = ease(scrollFrac());
  gA.gain.setTargetAtTime(1 - w, ac.currentTime, 0.4);
  gB.gain.setTargetAtTime(w, ac.currentTime, 0.4);
}
addEventListener("scroll", updateMix, { passive: true });

// gemuruh mesin: hanya terdengar saat POV kokpit aktif, mengikuti dorongan roket
let engineGain, engineNoise;
function updateEngine() {
  if (!ac || !engineGain) return;
  const thrust = window.povOn || window.ignition ? window.shipThrust || 0 : 0;
  engineGain.gain.setTargetAtTime(thrust * 0.9, ac.currentTime, 0.2);
  requestAnimationFrame(updateEngine);
}

snd.onclick = () => {
  try {
    if (!ac) {
      ac = new AudioContext();
      gain = ac.createGain();
      gain.gain.value = 0;
      gain.connect(ac.destination);
      const musicA = new Audio("assets/vast-contemplative.mp3"),
        musicB = new Audio("assets/deep-space-reverie.mp3");
      musicA.loop = musicB.loop = true;
      gA = ac.createGain();
      gB = ac.createGain();
      ac.createMediaElementSource(musicA).connect(gA).connect(gain);
      ac.createMediaElementSource(musicB).connect(gB).connect(gain);
      musicA.play();
      musicB.play();
      updateMix();
      const b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate),
        d = b.getChannelData(0);
      let l = 0;
      for (let i = 0; i < d.length; i++) {
        l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = l * 3;
      }
      engineNoise = ac.createBufferSource();
      engineNoise.buffer = b;
      engineNoise.loop = true;
      const engineFilter = ac.createBiquadFilter();
      engineFilter.type = "lowpass";
      engineFilter.frequency.value = 180;
      engineGain = ac.createGain();
      engineGain.gain.value = 0;
      engineNoise.connect(engineFilter).connect(engineGain).connect(gain);
      engineNoise.start();
      updateEngine();
    }
    ac.resume();
    on = !on;
    gain.gain.setTargetAtTime(level(), ac.currentTime, 0.5);
    snd.textContent = "Suara: " + (on ? "nyala" : "mati");
    snd.setAttribute("aria-pressed", on);
  } catch (e) {
    snd.textContent = "Suara tidak tersedia";
  }
};
vol.oninput = () =>
  gain && gain.gain.setTargetAtTime(level(), ac.currentTime, 0.1);
fs.onclick = () => {
  const p = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
  p?.catch?.(() => {});
};
addEventListener("fullscreenchange", () => {
  fs.textContent = document.fullscreenElement
    ? "Keluar layar penuh"
    : "Layar penuh";
});
