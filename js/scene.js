import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const V = THREE.Vector3,
  R = (a, b) => a + Math.random() * (b - a),
  PI = Math.PI;
const small = Math.min(innerWidth, innerHeight) < 600,
  calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
const renderer = new THREE.WebGLRenderer({ antialias: true });
const dpr = Math.min(devicePixelRatio, small ? 1.5 : 2);
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(40, 1, 0.1, 1500);

// cahaya: satu matahari keras, pantulan biru Bumi, dan bayangan
const env = new THREE.Scene();
env.background = new THREE.Color(0x030305);
[
  [0xfff4e6, 14, [-6, 7, 8], 2],
  [0x5580b0, 0.9, [1, -9, -1], 6],
  [0xffffff, 0.25, [7, 2, 3], 3],
].forEach(([c, i, p, s]) => {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(s, 16, 16),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(c).multiplyScalar(i),
    }),
  );
  m.position.set(...p);
  env.add(m);
});
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(
  env,
  0.04,
).texture;
const sunDir = new V(-0.45, 0.6, 0.66).normalize();
const sun = new THREE.DirectionalLight(0xfff3e4, 3.1);
sun.position.copy(sunDir).multiplyScalar(15);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0x0c0e14, 0x5b83b8, 0.7));
// pantulan cahaya biru dari Bumi ke perut pesawat; menyala hanya saat di orbit
const earthshine = new THREE.DirectionalLight(0x6f9bd8, 0);
earthshine.position.set(50, -563, -178).normalize().multiplyScalar(15);
scene.add(earthshine);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sun.castShadow = true;
sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
sun.shadow.normalBias = 0.025;
sun.shadow.bias = -0.0003;
Object.assign(sun.shadow.camera, {
  left: -8,
  right: 8,
  top: 8,
  bottom: -8,
  near: 2,
  far: 32,
});

// langit: Bima Sakti digambar sekali ke cubemap, jadi tajam dan tetap ringan
const noise = `float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}`;
const dirAt = (az, el) =>
  new V(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    -Math.cos(el) * Math.cos(az),
  );
const gc = dirAt(-0.22, -0.14),
  gn = new V().crossVectors(gc, dirAt(0.42, 0.2)).normalize(),
  gs = new V().crossVectors(gn, gc);
{
  const sky = new THREE.Scene();
  sky.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(10, 64, 48),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { n0: { value: gn }, c0: { value: gc } },
        vertexShader:
          "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `uniform vec3 n0,c0;varying vec3 d;${noise}
  void main(){vec3 r=normalize(d);float lat=dot(r,n0)+(fbm(r*3.)-.5)*.11;float core=exp(-(1.-dot(r,c0))*5.);
  float w=.065+.055*core;float band=exp(-lat*lat/(w*w));
  float cloud=pow(fbm(r*11.+fbm(r*25.)*1.4),3.)*4.;float grain=.85+.3*n(r*260.);
  float dust=smoothstep(.42,.68,fbm(r*14.+fbm(r*31.)*1.8))*exp(-lat*lat/(w*w*.3));
  vec3 tint=mix(vec3(.36,.43,.6),vec3(1.,.8,.58),core*.85+.15*band);
  vec3 col=tint*band*cloud*grain*(.022+.11*core);col*=1.-.88*dust;
  col+=vec3(.0012,.0015,.0024)+vec3(.004,.005,.009)*exp(-lat*lat*9.);
  gl_FragColor=vec4(col,1.);}`,
      }),
    ),
  );
  const rt = new THREE.WebGLCubeRenderTarget(small ? 1024 : 2048, {
    type: THREE.HalfFloatType,
  });
  new THREE.CubeCamera(0.1, 100, rt).update(renderer, sky);
  scene.background = rt.texture;
}

// bintang: banyak yang redup, sedikit yang terang, warna sesuai suhu
const starU = { px: { value: dpr }, dim: { value: 1 } };
{
  const N = small ? 5000 : 11000,
    pos = [],
    col = [],
    sz = [],
    tints = [
      [0.65, 0.76, 1],
      [0.88, 0.92, 1],
      [1, 1, 1],
      [1, 0.93, 0.8],
      [1, 0.8, 0.6],
    ],
    v = new V();
  for (let i = 0; i < N; i++) {
    if (i % 2) {
      do v.set(R(-1, 1), R(-1, 1), R(-1, 1));
      while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
      v.normalize();
    } else {
      const a = R(-PI, PI),
        l = (R(-1, 1) + R(-1, 1) + R(-1, 1)) * 0.09;
      v.copy(gc)
        .multiplyScalar(Math.cos(a))
        .addScaledVector(gs, Math.sin(a))
        .addScaledVector(gn, l)
        .normalize();
    }
    pos.push(v.x * 1200, v.y * 1200, v.z * 1200);
    const m = Math.pow(Math.random(), 9),
      c = tints[(Math.random() * 5) | 0],
      b = 0.1 + m * 1.9 + Math.random() * 0.15;
    col.push(c[0] * b, c[1] * b, c[2] * b);
    sz.push(1 + m * 2.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("c", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("s", new THREE.Float32BufferAttribute(sz, 1));
  const pts = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: starU,
      vertexShader: `attribute vec3 c;attribute float s;uniform float px,dim;varying vec3 k;
  void main(){k=c*dim;
  gl_PointSize=max(1.5,s*px);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        "varying vec3 k;void main(){gl_FragColor=vec4(k,smoothstep(.5,.1,length(gl_PointCoord-.5)));}",
    }),
  );
  pts.frustumCulled = false;
  scene.add(pts);
}

// pesawat ulang-alik; koordinat dijiplak dari piksel foto acuan
const mat = (color, metalness = 0.6, roughness = 0.3, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...extra });
const K = 0.0083,
  X = (px) => (px - 237) * K,
  Y = (py) => (335 - py) * K;
function tiles() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d");
  x.fillStyle = "#e2e3e1";
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 32; i++)
    for (let j = 0; j < 32; j++) {
      const v = R(212, 242) | 0;
      x.fillStyle = `rgb(${v},${v},${v - 2})`;
      x.fillRect(i * 16 + 1, j * 16 + 1, 15, 15);
    }
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(70,72,76,${R(0.02, 0.06)})`;
    x.fillRect(R(0, 500), R(0, 500), R(2, 8), R(12, 70));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const tileMap = tiles();
const steel = mat(0x9aa3b2, 1, 0.3),
  dark = mat(0x15171c, 0.4, 0.55, { side: THREE.DoubleSide });
const white = mat(0xeeeeec, 0, 0.6, {
    map: tileMap,
    bumpMap: tileMap,
    bumpScale: 0.25,
  }),
  grey = mat(0xd6d7d4, 0, 0.65, {
    map: tileMap,
    bumpMap: tileMap,
    bumpScale: 0.25,
  }),
  black = mat(0x0c0c0e, 0, 0.6, { bumpMap: tileMap, bumpScale: 1 }),
  bellyMat = mat(0x141518, 0, 0.7, {
    bumpMap: tileMap,
    bumpScale: 0.4,
    side: THREE.DoubleSide,
  });
const rocket = new THREE.Group(),
  body = new THREE.Group();
rocket.add(body);
scene.add(rocket);
const mesh = (g, m, parent = body, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
};
function tex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// badan
const prof = [
  [560, 48],
  [540, 52],
  [400, 52],
  [250, 51],
  [170, 49],
  [130, 41],
  [100, 33],
  [80, 24],
  [68, 14],
  [65, 0.5],
];
const FLAT = 0.55;
const hullG = new THREE.LatheGeometry(
  prof.map(([py, r]) => new THREE.Vector2(r * K, Y(py))),
  96,
  -PI,
);
{
  const p = hullG.attributes.position,
    u = hullG.attributes.uv;
  for (let i = 0; i < p.count; i++)
    u.setY(i, (p.getY(i) - Y(560)) / (Y(65) - Y(560)));
  // perut rata seperti orbiter asli (sisi -z), punggung tetap bulat
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    p.setZ(i, Math.max(p.getZ(i), -FLAT * r));
  }
  hullG.computeVertexNormals();
}
const skin = tex(1024, 2048, (x) => {
  const cy = (py) => ((py - 65) / 495) * 2048,
    cx = (dx, r) => (0.5 + Math.asin(dx / r) / (2 * PI)) * 1024;
  x.fillStyle = "#e4e5e2";
  x.fillRect(0, 0, 1024, 2048);
  for (let i = 0; i < 200; i++) {
    x.fillStyle = `rgba(70,75,80,${R(0.01, 0.04)})`;
    x.fillRect(R(0, 1000), R(0, 2000), R(20, 90), R(20, 90));
  }
  x.strokeStyle = "rgba(55,58,64,.75)";
  x.lineWidth = 5;
  [165, 232, 303, 375, 447].forEach((py) => {
    x.beginPath();
    x.moveTo(0, cy(py));
    x.lineTo(1024, cy(py));
    x.stroke();
  });
  x.lineWidth = 1;
  x.strokeStyle = "rgba(70,72,78,.28)";
  for (let a = 0; a < 1024; a += 22) {
    x.beginPath();
    x.moveTo(a, cy(160));
    x.lineTo(a, 2048);
    x.stroke();
  }
  for (let b = cy(160); b < 2048; b += 22) {
    x.beginPath();
    x.moveTo(0, b);
    x.lineTo(1024, b);
    x.stroke();
  }
  for (let i = 0; i < 700; i++) {
    const v = R(195, 245) | 0;
    x.fillStyle = `rgba(${v},${v},${v},.22)`;
    x.fillRect((R(0, 46) | 0) * 22, cy(160) + (R(0, 82) | 0) * 22, 21, 21);
  }
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `rgba(70,72,76,${R(0.015, 0.05)})`;
    x.fillRect(R(0, 1020), R(cy(160), 2000), R(2, 6), R(30, 140));
  }
  // sisi bawah badan: ubin pelindung panas hitam, batasnya sedikit bergelombang
  for (let b = cy(90); b < 2048; b += 22) {
    const edge = 0.235 * 1024 + Math.sin(b * 0.011) * 6;
    for (let a = 0; a < 1024; a += 22) {
      if (a > edge && a + 21 < 1024 - edge) continue;
      x.fillStyle = "#0b0b0d";
      x.fillRect(a, b, 22, 22);
      const v = R(16, 34) | 0;
      x.fillStyle = `rgb(${v},${v},${v + 3})`;
      x.fillRect(a, b, 21, 21);
    }
  }
  x.lineWidth = 4;
  x.strokeStyle = "rgba(55,58,64,.75)";
  [0.41, 0.59].forEach((u) => {
    x.beginPath();
    x.moveTo(u * 1024, cy(175));
    x.lineTo(u * 1024, cy(447));
    x.stroke();
    for (let b = cy(180); b < cy(445); b += 46) {
      x.fillStyle = "#55585f";
      x.fillRect(u * 1024 - 7, b, 14, 12);
    }
  });
  [0.25, 0.5, 0.75].forEach((u) => {
    x.beginPath();
    x.moveTo(u * 1024, cy(165));
    x.lineTo(u * 1024, cy(447));
    x.stroke();
  });
  x.fillStyle = "#101116";
  x.fillRect(0, 0, 1024, cy(84));
  const poly = (pts, r) => {
    x.beginPath();
    pts.forEach(([dx, py], i) => x[i ? "lineTo" : "moveTo"](cx(dx, r), cy(py)));
    x.closePath();
    x.fill();
  };
  [-1, 1].forEach((s) => {
    poly(
      [
        [s * 6, 121],
        [s * 19, 120],
        [s * 17, 132],
        [s * 6, 134],
      ],
      40,
    );
    poly(
      [
        [s * 23, 122],
        [s * 33, 131],
        [s * 31, 143],
        [s * 21, 134],
      ],
      42,
    );
    x.lineWidth = 7;
    x.strokeStyle = "#101116";
    x.strokeRect(cx(s * 9, 48) - 10, cy(147), 20, cy(158) - cy(147));
  });
});
mesh(
  hullG,
  mat(0xffffff, 0, 0.62, { map: skin, bumpMap: skin, bumpScale: 0.8 }),
).scale.z = 0.85;
mesh(
  (() => {
    const g = new THREE.CircleGeometry(48 * K, 48),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setY(i, Math.max(p.getY(i), -FLAT * 48 * K) * 0.85);
    return g;
  })(),
  dark,
  body,
  0,
  Y(560),
  0,
).rotation.x = PI / 2;

// sayap delta
const half = [
  [282, 185],
  [298, 205],
  [310, 300],
  [322, 355],
  [345, 385],
  [425, 462],
  [437, 490],
  [440, 528],
  [305, 550],
];
const outline = [
  ...half,
  ...half
    .slice()
    .reverse()
    .map(([x, y]) => [474 - x, y]),
];
const ws = new THREE.Shape(
  outline.map(([x, y]) => new THREE.Vector2(X(x), Y(y))),
);
mesh(
  new THREE.ExtrudeGeometry(ws, {
    depth: 0.08,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 3,
  }),
  grey,
  body,
  0,
  0,
  -0.2,
);
// perut sayap: ubin hitam
mesh(new THREE.ShapeGeometry(ws), bellyMat, body, 0, 0, -0.228);
const zf = -0.085;
[half, half.map(([x, y]) => [474 - x, y])].forEach((side) => {
  const c = new THREE.CurvePath();
  for (let i = 0; i < side.length - 2; i++)
    c.add(
      new THREE.LineCurve3(
        new V(X(side[i][0]), Y(side[i][1]), zf - 0.03),
        new V(X(side[i + 1][0]), Y(side[i + 1][1]), zf - 0.03),
      ),
    );
  mesh(new THREE.TubeGeometry(c, 160, 0.045, 10), black);
});
[
  [42, 185],
  [290, 438],
].forEach(([a, b]) => {
  mesh(
    new THREE.BoxGeometry((b - a) * K, 24 * K, 0.02),
    black,
    body,
    X((a + b) / 2),
    Y(501),
    zf,
  );
  mesh(
    new THREE.BoxGeometry((b - a) * K, 0.015, 0.02),
    black,
    body,
    X((a + b) / 2),
    Y(528),
    zf,
  );
  [0.33, 0.68].forEach((f) =>
    mesh(
      new THREE.BoxGeometry(0.015, 44 * K, 0.022),
      black,
      body,
      X(a + (b - a) * f),
      Y(525),
      zf,
    ),
  );
});
// garis panel sayap
[
  [
    [182, 385],
    [115, 450],
    [115, 482],
  ],
].forEach((l) => {
  for (let i = 0; i < 2; i++) {
    const [x1, y1] = l[i],
      [x2, y2] = l[i + 1];
    const o = mesh(
      new THREE.BoxGeometry(Math.hypot(x2 - x1, y2 - y1) * K, 0.012, 0.01),
      dark,
      body,
      X((x1 + x2) / 2),
      Y((y1 + y2) / 2),
      zf,
    );
    o.rotation.z = Math.atan2(y1 - y2, x2 - x1);
  }
});
const decal = (w, h, t, px, py) =>
  mesh(
    new THREE.PlaneGeometry(w * K, h * K),
    new THREE.MeshStandardMaterial({
      map: t,
      transparent: true,
      roughness: 0.6,
    }),
    body,
    X(px),
    Y(py),
    zf + 0.02,
  );
decal(
  34,
  22,
  tex(150, 100, (x) => {
    x.fillStyle = "#ce1126";
    x.fillRect(0, 0, 150, 50);
    x.fillStyle = "#fff";
    x.fillRect(0, 50, 150, 50);
  }),
  160,
  463,
);
decal(
  100,
  30,
  tex(500, 150, (x) => {
    x.fillStyle = "#121318";
    x.font = "bold 120px Arial,sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("SYNOGI", 250, 80, 490);
  }),
  345,
  469,
);

// pod mesin belakang, nosel, dan sirip tegak
[199, 276].forEach((px) => {
  const pod = new THREE.LatheGeometry(
    [
      [0, 455],
      [16, 458],
      [25, 470],
      [29, 500],
      [30, 530],
      [24, 538],
      [0, 538],
    ]
      .map(([r, py]) => new THREE.Vector2(r * K, Y(py)))
      .reverse(),
    48,
  );
  mesh(pod, grey, body, X(px), 0, 0.3);
  [480, 495, 510, 525].forEach(
    (py) =>
      (mesh(
        new THREE.TorusGeometry(29.5 * K, 0.014, 8, 48),
        steel,
        body,
        X(px),
        Y(py),
        0.3,
      ).rotation.x = PI / 2),
  );
  mesh(
    new THREE.CylinderGeometry(13 * K, 17 * K, 30 * K, 32, 1, true),
    white,
    body,
    X(px + (px < 237 ? -7 : 7)),
    Y(550),
    0.2,
  );
});
// tiga mesin utama (susunan segitiga) berbentuk lonceng, plus body flap di bawahnya
const bellG = new THREE.LatheGeometry(
    [
      [0.14, -0.37],
      [0.127, -0.24],
      [0.1, -0.11],
      [0.062, 0],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    40,
  ),
  bellMat = mat(0x70747e, 0.7, 0.38, { side: THREE.DoubleSide }),
  SSME = [
    [0, 0.2],
    [-0.19, -0.04],
    [0.19, -0.04],
  ];
for (const [x, z] of SSME) mesh(bellG, bellMat, body, x, Y(556), z);
mesh(new THREE.BoxGeometry(0.56, 0.22, 0.025), dark, body, 0, Y(570), -0.2);
const fs2 = new THREE.Shape(
  [
    [0.3, 440],
    [1.35, 535],
    [1.45, 585],
    [1.05, 592],
    [0.3, 560],
  ].map(([z, py]) => new THREE.Vector2(z, Y(py))),
);
const tail = mesh(
  new THREE.ExtrudeGeometry(fs2, {
    depth: 0.05,
    bevelEnabled: true,
    bevelSize: 0.015,
    bevelThickness: 0.015,
  }),
  white,
  body,
  0.025,
  0,
  0,
);
tail.rotation.y = -PI / 2;

// api: inti panas, ekor tipis transparan; di ruang hampa (vac=1) melebar dan nyaris bening
const flameU = { t: { value: 0 }, vac: { value: 0 } };
function flame(r, len, inner, outer, power, px, py, z, vac = flameU.vac) {
  const g = new THREE.CylinderGeometry(r * 0.7, r * 1.5, len, 48, 48, true);
  g.translate(0, -len / 2, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      t: flameU.t,
      vac,
      a: { value: new THREE.Color(inner) },
      b: { value: new THREE.Color(outer) },
      pw: { value: power },
    },
    vertexShader: `uniform float t,vac;varying vec2 v;varying vec3 q,nn,e;${noise}
  void main(){v=uv;vec3 p=position;float k=1.-uv.y;p.xz*=1.+k*(n(vec3(p.x*5.,p.y*3.+t*11.,p.z*5.))-.5)*.55;p.xz*=1.+k*vac*2.2;q=p;
  vec4 mv=modelViewMatrix*vec4(p,1.);nn=normalize(normalMatrix*normal);e=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float t,pw,vac;uniform vec3 a,b;varying vec2 v;varying vec3 q,nn,e;${noise}
  void main(){float k=1.-v.y;float f=fbm(vec3(q.x*8.,q.y*3.+t*13.,q.z*8.));float rim=clamp(abs(dot(normalize(nn),normalize(e))),1e-4,1.);
  float core=pow(rim,4.)*exp(-k*mix(4.,7.,vac))*mix(1.,.75,vac);float diamond=pow(max(0.,sin(k*34.)),6.)*exp(-k*5.)*pow(rim,3.)*(1.-vac);
  vec3 col=mix(a,b,smoothstep(0.,.55,k));float al=pow(max(v.y,1e-4),mix(1.6,2.6,vac))*pow(rim,2.2)*(.3+f)*mix(1.,.4,vac);
  gl_FragColor=vec4(col*pw*al+vec3(1.,.97,.92)*(core*2.6+diamond*1.4),1.);}`,
  });
  return mesh(g, m, body, X(px), Y(py), z);
}
const flames = SSME.map(([x, z]) =>
  flame(0.095, 2.9, 0xcfe0ff, 0x4f63d8, 1.2, 237 + x / K, 598, z),
);
const glow = new THREE.PointLight(0xff7a30, 3, 5, 2);
glow.position.set(0, Y(640), 0.3);
body.add(glow);
body.position.y = 0.3;
rocket.scale.setScalar(1.15);
body.traverse((o) => {
  if (o.isMesh && !o.material.isShaderMaterial) {
    o.castShadow = o.receiveShadow = true;
  }
});

// sprite bercahaya untuk partikel
const dot = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d"),
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.35, "rgba(255,255,255,.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const spr = (color, opacity = 1) =>
  new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: dot,
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

// Bumi: laut Blue Marble, daratan 4K, lampu kota, awan asli + relief (tekstur Solar System Scope, CC BY 4.0).
// Di layar kecil tekstur diperkecil ke 2K supaya memori GPU ponsel tidak jebol.
function earthTex(url, srgb = true) {
  const t = new THREE.Texture();
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  new THREE.ImageLoader().load(url, (img) => {
    if (small && img.width > 2048) {
      const c = document.createElement("canvas");
      c.width = 2048;
      c.height = 1024;
      c.getContext("2d").drawImage(img, 0, 0, 2048, 1024);
      img = c;
    }
    t.image = img;
    t.needsUpdate = true;
  });
  return t;
}
const E_R = 430,
  E_C = new V(50, -563, -178);
const earthU = {
  ocean: { value: earthTex("assets/earth.jpg") },
  day: { value: earthTex("assets/earth-day-4k.jpg") },
  night: { value: earthTex("assets/earth-night-4k.jpg") },
  data: { value: earthTex("assets/earth-clouds-bump-4k.jpg", false) },
  L: { value: sunDir.clone() },
  Lo: { value: new V() },
  cu: { value: 0 },
  t: { value: 0 },
};
// ew/nr: arah timur dan utara permukaan, untuk relief dan bayangan awan
const earthVS = `varying vec2 v;varying vec3 p,nw,wp,ew,nr;void main(){v=uv;p=position;vec3 n0=normalize(position);
 mat3 M=mat3(modelMatrix);nw=normalize(M*normal);ew=M*normalize(vec3(n0.z,0.,-n0.x)+1e-5);nr=M*normalize(vec3(0.,1.,0.)-n0.y*n0+1e-5);
 wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`;
const globe = mesh(
  new THREE.SphereGeometry(E_R, 192, 128),
  new THREE.ShaderMaterial({
    uniforms: earthU,
    vertexShader: earthVS,
    fragmentShader: `uniform sampler2D ocean,day,night,data;uniform vec3 L,Lo;uniform float cu;varying vec2 v;varying vec3 p,nw,wp,ew,nr;
 void main(){vec4 dt=texture2D(data,v);float land=smoothstep(.12,.3,dt.g),sea=1.-land;
 vec3 c=mix(texture2D(ocean,v).rgb,texture2D(day,v).rgb,land);
 float hx=clamp(texture2D(data,v+vec2(1./4096.,0.)).r-dt.r,-.04,.04),hy=clamp(texture2D(data,v+vec2(0.,1./2048.)).r-dt.r,-.04,.04);
 vec3 N0=normalize(nw),N=normalize(N0-(normalize(ew)*hx+normalize(nr)*hy)*3.*land*land),E=normalize(cameraPosition-wp);
 vec3 n0=normalize(p),lt=Lo-dot(Lo,n0)*n0,e=normalize(vec3(n0.z,0.,-n0.x)+1e-5),no=normalize(vec3(0.,1.,0.)-n0.y*n0+1e-5);
 vec2 sh=vec2(dot(lt,e)/(6.2832*max(length(n0.xz),.05)),dot(lt,no)/3.1416)*.012;
 float shadow=smoothstep(.15,.85,texture2D(data,v+vec2(cu,0.)+sh).b);
 float d=smoothstep(-.08,.55,dot(N,L));
 float spec=pow(max(dot(reflect(-L,N0),E),0.),60.)*sea*(1.-shadow);
 vec3 col=c*(d*.97+.03)*(1.-.5*shadow*d)+vec3(1.,.9,.75)*spec*.55;
 float nightK=1.-smoothstep(-.18,.1,dot(N0,L));col+=texture2D(night,v).rgb*nightK*1.5*(1.-.6*shadow);
 float tq=(dot(N0,L)-.03)/.13;float tw=exp(-tq*tq);col*=mix(vec3(1.),vec3(1.25,.72,.45),tw);col+=vec3(.16,.05,.012)*tw;
 float rim=pow(clamp(1.-dot(N0,E),0.,1.),4.);col=mix(col,mix(vec3(.25,.5,.98)*(d+.1),vec3(1.,.36,.08)*.8,tw),clamp(rim*.7+.015,0.,1.));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  }),
  scene,
);
globe.position.copy(E_C);
globe.quaternion.set(-0.20363, 0.63896, -0.71743, 0.18856);
// lapisan awan: bola terpisah sedikit di atas permukaan, bergeser lebih cepat dari putaran Bumi
mesh(
  new THREE.SphereGeometry(E_R * 1.006, 192, 128),
  new THREE.ShaderMaterial({
    uniforms: earthU,
    vertexShader: earthVS,
    transparent: true,
    depthWrite: false,
    fragmentShader: `uniform sampler2D data;uniform vec3 L;uniform float cu;varying vec2 v;varying vec3 nw,wp;
 void main(){float a=smoothstep(.15,.85,texture2D(data,v+vec2(cu,0.)).b);vec3 N=normalize(nw),E=normalize(cameraPosition-wp);
 float d=smoothstep(-.12,.5,dot(N,L));float rim=pow(clamp(1.-dot(N,E),0.,1.),3.);
 float tq=(dot(N,L)-.05)/.15;float tw=exp(-tq*tq);
 gl_FragColor=vec4(vec3(.97,.98,1.)*(d*.95+.02)*mix(vec3(1.),vec3(1.3,.68,.38),tw)+vec3(.1,.03,0.)*tw,a*.92*(1.-.5*rim));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  }),
  globe,
);
// arah matahari saat malam orbit (bagian Kontak): terminator menyapu Bumi, lampu kota menyala
const nightL = sunDir
  .clone()
  .addScaledVector(E_C.clone().negate().normalize(), -1.1)
  .normalize();
const globeInv = new THREE.Quaternion();
const halo = mesh(
  new THREE.SphereGeometry(E_R * 1.025, 192, 128),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: earthU,
    vertexShader: earthVS,
    fragmentShader: `uniform vec3 L;varying vec3 nw,wp;void main(){vec3 E=normalize(cameraPosition-wp);
 float k=clamp(-dot(normalize(nw),E)/.22,0.,1.);float d=smoothstep(-.3,.6,dot(normalize(nw),L));
 float tq=dot(normalize(nw),L)/.2;float tw=exp(-tq*tq);
 vec3 glowC=mix(vec3(.2,.5,1.)*(d+.1)*1.3,vec3(1.,.34,.07)*1.5,tw);gl_FragColor=vec4(glowC*pow(k,2.2),1.);}`,
  }),
  scene,
);
halo.position.copy(E_C);

// satelit produk: melintas pelan di orbit dekat pesawat pada bagian Karya
const panelTex = tex(256, 64, (x) => {
  x.fillStyle = "#0d1733";
  x.fillRect(0, 0, 256, 64);
  x.strokeStyle = "#3a5590";
  x.lineWidth = 2;
  for (let a = 0; a <= 256; a += 32) x.strokeRect(a, 0, 32, 64);
  x.beginPath();
  x.moveTo(0, 32);
  x.lineTo(256, 32);
  x.stroke();
});
const foil = mat(0xc9a24a, 1, 0.32),
  panelMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    metalness: 0.5,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
function satellite(color) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.52), foil));
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.32), panelMat);
    p.position.x = s * 0.82;
    g.add(p);
    const boom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6),
      steel,
    );
    boom.rotation.z = PI / 2;
    boom.position.x = s * 0.3;
    g.add(boom);
  }
  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.1, 24, 1, true),
    mat(0xe6e6e2, 0.2, 0.5, { side: THREE.DoubleSide }),
  );
  dish.position.z = 0.32;
  dish.rotation.x = -PI / 2;
  g.add(dish);
  const beacon = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: dot,
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  beacon.scale.setScalar(0.5);
  g.add(beacon);
  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  g.add(hit);
  g.visible = false;
  scene.add(g);
  return { g, beacon, hit };
}
const sats = [
  {
    name: "Unapos",
    desc: "Sistem kasir (POS) multi-tenant.",
    color: 0x35d6c3,
    // titik di layar (pecahan lebar/tinggi) dan jarak dari kamera: [desktop, ponsel]
    at: [
      [0.6, 0.2, 20],
      [0.2, 0.22, 26],
    ],
    phase: 0.46,
  },
  {
    name: "Dantal",
    desc: "Platform Earned Wage Access berbasis koperasi.",
    color: 0xffc46b,
    at: [
      [0.88, 0.34, 26],
      [0.82, 0.24, 32],
    ],
    phase: 0.52,
  },
].map((s) => ({
  ...s,
  ...satellite(s.color),
  u: new V(),
  w: new V(),
  rad: 0,
  hover: 0,
}));
// orbit tiap satelit: lingkaran besar mengelilingi pusat Bumi yang melewati titik
// yang tampak di posisi layar targetnya dari kamera kejar
const refCam = new THREE.PerspectiveCamera();
function placeSats(w, h, m) {
  refCam.copy(cam);
  refCam.fov = baseFov;
  refCam.position.copy(home);
  refCam.up.set(0, 1, 0);
  refCam.lookAt(look);
  refCam.setViewOffset(w, h, m ? 0 : -w * 0.15, m ? h * 0.23 : 0, w, h);
  refCam.updateMatrixWorld();
  for (const s of sats) {
    const [sx, sy, dist] = s.at[m ? 1 : 0];
    const p = new V(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(refCam);
    p.sub(home).normalize().multiplyScalar(dist).add(home);
    s.u.copy(p).sub(E_C);
    s.rad = s.u.length();
    s.u.normalize();
    s.w
      .set(1, 0, -0.35)
      .addScaledVector(s.u, -s.u.x + 0.35 * s.u.z)
      .normalize();
  }
}

// matahari yang terlihat, dengan silau lensa di dalam scene (ikut terfoto)
const sunGlow = [
  [0xfff6e8, 9, 34],
  [0xffe2b0, 0.1, 140],
].map(([c, k, size]) => {
  const s = spr(new THREE.Color(c).multiplyScalar(k));
  s.scale.setScalar(size);
  scene.add(s);
  return s;
});
const flares = [
  [1, 0.2, 0xfff1d6, 0.4],
  [0.55, 0.06, 0x7fb4ff, 0.5],
  [0.25, 0.13, 0x9a8cff, 0.22],
  [-0.2, 0.05, 0x7fffd0, 0.45],
  [-0.55, 0.22, 0xffb070, 0.18],
  [-0.9, 0.09, 0x80c8ff, 0.3],
].map(([at, size, color, opacity]) => {
  const s = spr(color, 0);
  s.material.depthTest = false;
  s.renderOrder = 20;
  scene.add(s);
  return { s, at, size, opacity };
});
const sunRay = new THREE.Raycaster(),
  sunDirNow = new V(),
  sunPos = new V(),
  flareP = new V(),
  toEarth = new V();
let sunSeen = 0,
  reached = false;
function updateSun(dt, fly) {
  sunDirNow.copy(earthU.L.value);
  sunPos.copy(cam.position).addScaledVector(sunDirNow, 1000);
  for (const s of sunGlow) {
    s.position.copy(sunPos);
    s.visible = fly > 0.9;
  }
  flareP.copy(sunPos).project(cam);
  const front =
    flareP.z < 1 && Math.abs(flareP.x) < 1.15 && Math.abs(flareP.y) < 1.15;
  // tertutup Bumi atau pesawat?
  let clear = fly > 0.9 && front;
  if (clear) {
    toEarth.copy(globe.position).sub(cam.position);
    const b = toEarth.dot(sunDirNow);
    if (b > 0 && toEarth.lengthSq() - b * b < E_R * E_R) clear = false;
  }
  if (clear) {
    sunRay.set(cam.position, sunDirNow);
    sunRay.camera = cam;
    clear = !sunRay.intersectObjects(hullParts, false).length;
  }
  sunSeen += ((clear ? 1 : 0) - sunSeen) * Math.min(1, dt * 8);
  const sx = flareP.x,
    sy = flareP.y,
    h = 2 * 3 * Math.tan((cam.fov * PI) / 360);
  for (const f of flares) {
    f.s.visible = sunSeen > 0.02;
    if (!f.s.visible) continue;
    flareP
      .set(sx * f.at, sy * f.at, 0.5)
      .unproject(cam)
      .sub(cam.position)
      .normalize();
    f.s.position.copy(cam.position).addScaledVector(flareP, 3);
    f.s.scale.setScalar(h * f.size);
    f.s.material.opacity = f.opacity * sunSeen;
  }
}

// benda lintas: sampah antariksa (tahap roket bekas, panel lepas, serpihan).
// Material sendiri, supaya tidak ikut terpotong bidang rakit milik pesawat.
const scrapMat = mat(0x8d9096, 0.8, 0.45),
  scrapDark = mat(0x22242a, 0.5, 0.6, { side: THREE.DoubleSide });
function debris() {
  const g = new THREE.Group(),
    kind = (Math.random() * 3) | 0;
  if (kind === 0) {
    mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.1, 32), scrapMat, g);
    mesh(
      new THREE.CylinderGeometry(0.1, 0.2, 0.26, 24, 1, true),
      scrapDark,
      g,
      0,
      -0.68,
    );
    for (const y of [-0.4, 0.1, 0.45])
      mesh(
        new THREE.TorusGeometry(0.265, 0.016, 8, 32),
        foil,
        g,
        0,
        y,
      ).rotation.x = PI / 2;
  } else if (kind === 1) {
    mesh(new THREE.PlaneGeometry(1.5, 0.45), panelMat, g).rotation.z = 0.1;
    mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6),
      scrapMat,
      g,
      -0.95,
      0.05,
    ).rotation.z = 1.35;
  } else {
    for (let i = 0; i < 7; i++)
      mesh(
        new THREE.BoxGeometry(R(0.06, 0.3), R(0.04, 0.2), R(0.01, 0.05)),
        Math.random() < 0.4 ? foil : scrapMat,
        g,
        R(-0.6, 0.6),
        R(-0.5, 0.5),
        R(-0.4, 0.4),
      ).rotation.set(R(0, 3), R(0, 3), R(0, 3));
  }
  g.rotation.set(R(0, 3), R(0, 3), R(0, 3));
  return g;
}
// stasiun luar angkasa yang melintas pelan jauh di belakang
const station = new THREE.Group();
{
  const hullMat = mat(0xd9dade, 0.3, 0.5);
  mesh(new THREE.BoxGeometry(6, 0.12, 0.12), scrapMat, station);
  for (const x of [-2.7, -1.9, 1.9, 2.7])
    for (const y of [-0.85, 0.85])
      mesh(new THREE.PlaneGeometry(0.6, 1.4), panelMat, station, x, y);
  mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 2, 24),
    hullMat,
    station,
    0,
    0,
    0.1,
  );
  mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 1.3, 24),
    hullMat,
    station,
    0,
    0.35,
    0.1,
  ).rotation.z = PI / 2;
  for (const x of [-0.7, 0.7])
    mesh(new THREE.PlaneGeometry(0.3, 0.9), hullMat, station, x, -0.6);
  station.visible = false;
  scene.add(station);
}
// arah terbang: maju menyerong ke kanan depan
const dir = new V(),
  right = new V(),
  up = new V(),
  basis = new THREE.Quaternion(),
  look = new V(0.2, 0.3, -2),
  home = new V();
const objs = [],
  FAR = 60;
function heading(yaw) {
  dir.set(Math.sin(yaw), 0.16, -Math.cos(yaw)).normalize();
  right.crossVectors(dir, new V(0, 1, 0)).normalize();
  up.crossVectors(right, dir);
  basis.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, dir, up));
}
function spawn(
  o,
  {
    r,
    u = 0,
    speed = 6,
    drift = 0,
    spin = true,
    radius = 0.6,
    lane = true,
    far = FAR,
  },
) {
  r ??= (Math.random() < 0.5 ? -1 : 1) * R(0.2, 2);
  o.position
    .copy(dir)
    .multiplyScalar(far)
    .addScaledVector(right, r)
    .addScaledVector(up, u);
  scene.add(o);
  const v = dir.clone().multiplyScalar(-speed).addScaledVector(right, drift);
  if (!spin) o.userData.fixed = true;
  objs.push({
    o,
    v,
    radius,
    lane,
    age: 0,
    size: o.scale.x,
    spin: spin ? new V(R(-0.4, 0.4), R(-0.4, 0.4), R(-0.3, 0.3)) : null,
  });
}
const laneBusy = () => objs.some((o) => o.lane);
const timers = [
  {
    t: 5,
    every: [16, 26],
    run() {
      if (laneBusy()) return false;
      const g = debris();
      spawn(g, { u: R(-0.4, 0.6), speed: R(5, 7), radius: 0.9 });
      return true;
    },
  },
];
// tahap pembuatan: kertas, garis, rakit, uji, terbang
renderer.localClippingEnabled = true;
const paperU = { a: { value: 1 }, px: { value: dpr }, d: { value: 0 } };
const paper = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms: paperU,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `uniform float a,px,d;void main(){vec2 p=gl_FragCoord.xy/px;
 vec2 f=abs(mod(p,24.)-12.),g=abs(mod(p,120.)-60.);float l=max(step(11.4,max(f.x,f.y))*.035,step(59.3,max(g.x,g.y))*.09);
 gl_FragColor=vec4(mix(vec3(1.18-l*2.),vec3(.004+l*.05),d),a);}`,
  }),
);
paper.frustumCulled = false;
paper.renderOrder = -10;
scene.add(paper);
const solids = [],
  clip = new THREE.Plane(),
  cutLocal = new THREE.Plane(new V(0, -1, 0), 0),
  mats = new Set();
body.traverse((o) => {
  if (o.isMesh && !o.material.isShaderMaterial) {
    solids.push(o);
    mats.add(o.material);
  }
});
mats.forEach((m) => {
  m.clippingPlanes = [clip];
  m.clipShadows = true;
});
const hullParts = solids.filter((o) => o.geometry.type !== "PlaneGeometry");
const inkMat = new THREE.LineBasicMaterial({
    color: 0x14181a,
    transparent: true,
  }),
  meshMat = new THREE.LineBasicMaterial({ color: 0x0b7f73, transparent: true });
const inks = solids.map((o) => {
  const g =
    o.geometry.type === "PlaneGeometry"
      ? new THREE.BufferGeometry()
      : new THREE.EdgesGeometry(o.geometry, 28);
  const l = new THREE.LineSegments(g, inkMat);
  o.updateMatrix();
  l.applyMatrix4(o.matrix);
  body.add(l);
  return l;
});
// garis luar badan dan sambungan panel untuk tahap sketsa
{
  const pts = [],
    add = (a, b) => pts.push(a[0], a[1], 0.46, b[0], b[1], 0.46);
  for (const s of [-1, 1])
    for (let i = 0; i < prof.length - 1; i++)
      add(
        [s * prof[i][1] * K, Y(prof[i][0])],
        [s * prof[i + 1][1] * K, Y(prof[i + 1][0])],
      );
  [
    [84, 26],
    [165, 49],
    [232, 50],
    [303, 51],
    [375, 52],
    [447, 52],
    [560, 48],
  ].forEach(([py, r]) => add([-r * K, Y(py)], [r * K, Y(py)]));
  add([0, Y(165)], [0, Y(447)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const l = new THREE.LineSegments(g, inkMat);
  body.add(l);
  inks.unshift(l);
}
const wires = [];
const addWire = (g, z = 1) => {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(g, 1), meshMat);
  l.scale.z = z;
  body.add(l);
  wires.push(l);
};
addWire(
  new THREE.LatheGeometry(
    prof.map(([py, r]) => new THREE.Vector2(r * K, Y(py))),
    20,
  ),
  0.85,
);
addWire(new THREE.ShapeGeometry(ws));
wires[1].position.z = -0.1;

// pendorong kecil (RCS) di hidung dan ekor: [x, y piksel, z, arah x, arah z]
const rcs = [
  [-0.34, 135, 0.05, -1, 0],
  [0.34, 135, 0.05, 1, 0],
  [-0.56, 500, 0.3, -1, 0],
  [0.56, 500, 0.3, 1, 0],
  [0, 108, 0.29, 0, 1],
].map(([x, py, z, dx, dz]) => {
  const g = new THREE.Group();
  g.position.set(x, Y(py), z);
  const puffs = [...Array(7)].map((_, i) => {
    const s = spr(0xdfe8ff, 0);
    s.position.set(dx * i * 0.075, 0, dz * i * 0.075);
    s.scale.setScalar(0.07 + i * 0.04);
    g.add(s);
    return s;
  });
  body.add(g);
  return { puffs, side: dx, k: 0, until: 0 };
});

// ruang kargo terbuka: rongga gelap di punggung badan, dua pintu berengsel, lengan robot.
// Dibuat setelah daftar garis sketsa, jadi hanya muncul saat di orbit.
const bayR = 0.437,
  bayA = 1.05,
  bayLen = Y(170) - Y(440),
  bayY = (Y(170) + Y(440)) / 2;
const bayShell = (r, from, len, m) => {
  const g = new THREE.CylinderGeometry(r, r, bayLen, 32, 1, true, from, len);
  g.scale(1, 1, 0.85);
  return new THREE.Mesh(g, m);
};
const bayDark = new THREE.MeshStandardMaterial({
  color: 0x17181d,
  roughness: 0.85,
  metalness: 0.2,
});
const radiator = new THREE.MeshStandardMaterial({
  map: tex(256, 512, (x) => {
    x.fillStyle = "#c9ced6";
    x.fillRect(0, 0, 256, 512);
    x.strokeStyle = "#6d7480";
    x.lineWidth = 2;
    for (let i = 0; i < 512; i += 16) x.strokeRect(0, i, 256, 16);
    x.lineWidth = 5;
    for (let i = 0; i <= 512; i += 128) x.strokeRect(0, i, 256, 128);
  }),
  metalness: 0.75,
  roughness: 0.28,
  side: THREE.BackSide,
});
const bay = new THREE.Group();
const cavity = bayShell(bayR, -bayA, 2 * bayA, bayDark);
cavity.position.y = bayY;
bay.add(cavity);
for (let i = 0; i <= 4; i++) {
  const rib = new THREE.Mesh(
    new THREE.TorusGeometry(bayR, 0.012, 6, 32, 2 * bayA),
    steel.clone(),
  );
  rib.material.clippingPlanes = null;
  rib.rotation.set(PI / 2, 0, PI / 2 - bayA);
  const holder = new THREE.Group();
  holder.scale.z = 0.85;
  holder.position.y = Y(170) - (bayLen * i) / 4;
  rib.scale.set(1, 1, 1);
  holder.add(rib);
  bay.add(holder);
}
const payload = new THREE.Group();
mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.75, 24), foil, payload);
for (const y of [-0.39, 0.39])
  mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.05, 24),
    scrapMat,
    payload,
    0,
    y,
  );
mesh(new THREE.PlaneGeometry(0.22, 0.6), panelMat, payload, 0, 0, 0.175);
payload.position.set(0.03, Y(330), 0.38);
bay.add(payload);
const doors = [-1, 1].map((s) => {
  const hx = s * bayR * 1.02 * Math.sin(bayA),
    hz = bayR * 1.02 * Math.cos(bayA) * 0.85;
  const hinge = new THREE.Group();
  hinge.position.set(hx, bayY, hz);
  const from = s < 0 ? -bayA : 0;
  const outer = bayShell(bayR * 1.02, from, bayA, white.clone()),
    inner = bayShell(bayR * 1.005, from, bayA, radiator);
  outer.material.clippingPlanes = null;
  for (const o of [outer, inner]) o.position.set(-hx, 0, -hz);
  hinge.add(outer, inner);
  bay.add(hinge);
  return { hinge, s };
});
const armMat = mat(0xe8e8e4, 0.2, 0.5);
function armBone(parent, len) {
  mesh(
    new THREE.CylinderGeometry(0.028, 0.028, len, 12),
    armMat,
    parent,
    0,
    -len / 2,
  );
  mesh(new THREE.SphereGeometry(0.05, 16, 12), scrapDark, parent);
}
const shoulder = new THREE.Group(),
  elbow = new THREE.Group();
shoulder.position.set(-0.33, Y(200), 0.27);
armBone(shoulder, 0.95);
elbow.position.y = -0.95;
armBone(elbow, 0.8);
mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.12, 12), foil, elbow, 0, -0.84);
shoulder.add(elbow);
bay.add(shoulder);
bay.visible = false;
bay.traverse((o) => {
  if (o.isMesh) o.castShadow = o.receiveShadow = true;
});
body.add(bay);

// tumpukan peluncuran: tangki eksternal jingga + dua roket pendorong padat.
// Dibuat setelah garis sketsa/animasi rakit, jadi tidak ikut dua efek itu.
const TZ = -0.74,
  stack = new THREE.Group(),
  tank = new THREE.Group(),
  foam = mat(0xb4551c, 0, 0.92),
  band = mat(0x8a3f14, 0, 0.9),
  casing = mat(0xe9e9e6, 0.1, 0.55),
  ring = mat(0x4a4d55, 0.4, 0.6);
body.add(stack);
stack.add(tank);
const cyl = (g, m, r, from, to, r2 = r) =>
  mesh(
    new THREE.CylinderGeometry(r2, r, (to - from) * K, 48),
    m,
    g,
    0,
    Y((from + to) / 2),
    0,
  );
// hidung runcing: py adalah ujung atas, base tempat menempel
const ogive = (g, m, r, py, base) =>
  mesh(
    new THREE.LatheGeometry(
      [0, 0.25, 0.5, 0.72, 0.88, 0.97, 1].map(
        (k) =>
          new THREE.Vector2(
            r * Math.max(0.04, Math.sqrt(1 - k * k)),
            (base - py) * K * k,
          ),
      ),
      48,
    ),
    m,
    g,
    0,
    Y(base),
    0,
  );
cyl(tank, foam, 0.51, 140, 560);
ogive(tank, foam, 0.51, 15, 140);
cyl(tank, foam, 0.51, 560, 592, 0.51);
cyl(tank, band, 0.3, 592, 604, 0.51);
for (const py of [140, 262, 278, 470, 560]) cyl(tank, band, 0.516, py, py + 6);
const srbs = [-1, 1].map((side) => {
  const g = new THREE.Group();
  stack.add(g);
  cyl(g, casing, 0.21, 118, 598);
  ogive(g, casing, 0.21, 55, 118);
  cyl(g, ring, 0.27, 598, 626, 0.19);
  for (const py of [118, 250, 385, 500]) cyl(g, ring, 0.215, py, py + 5);
  const f = flame(0.15, 3.4, 0xfff0cf, 0xe0611c, 1.5, 237, 624, 0, {
    value: 0,
  });
  g.add(f);
  return { g, f, side };
});
// p1: pendorong dilepas, p2: tangki dilepas (digerakkan oleh posisi scroll)
function launchStack(thrust) {
  const p1 = Math.min(1, Math.max(0, (sm - 4.2) / 0.3)),
    p2 = Math.min(1, Math.max(0, (sm - 4.55) / 0.3)),
    away = 1 - ease((sm - 3.3) / 0.45);
  stack.visible = sm > 3.3 && p2 < 1;
  if (!stack.visible) return;
  stack.position.z = -away * 7;
  tank.position.set(0, -p2 * p2 * 9, TZ - p2 * 2);
  tank.rotation.x = -p2 * 0.7;
  for (const { g, f, side } of srbs) {
    g.visible = p1 < 1;
    g.position.set(side * (0.74 + p1 * 1.8), -p1 * p1 * 9, TZ - p1 * 0.8);
    g.rotation.set(p1 * 0.6, 0, -side * p1 * 0.8);
    const k = Math.min(1, thrust * 1.3) * (1 - ease(p1 * 3)) * (sm > 3.6);
    f.visible = k > 0.02;
    f.scale.set(k, k * (1 + Math.sin(t * 31 + side) * 0.05), k);
  }
}
const solidStars = scene.children.find(
  (o) => o.isPoints && o.material.uniforms === starU,
);
const secs = [...document.querySelectorAll("section")],
  links = [...document.querySelectorAll("nav a")],
  svg = document.getElementById("notes");
const scrollPos = () => {
  const y = scrollY;
  for (let i = 0; i < secs.length - 1; i++) {
    const a = secs[i].offsetTop,
      b = secs[i + 1].offsetTop;
    if (y < b) return i + Math.max(0, (y - a) / (b - a));
  }
  return secs.length - 1;
};
const ease = (x) => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};
let sm = scrollPos();
// anotasi: [tahap, x piksel acuan, y piksel acuan, z, teks, arah x, arah y]
const notes = [
  [0, 237, 75, 0.45, "ide pertama", 60, -55],
  [0, 70, 500, 0, "masalah yang mau dibereskan", -20, 90],
  [1, 237, 230, 0.45, "alur utama", 110, -30],
  [1, 420, 480, 0, "kebutuhan tiap pengguna", 20, 85],
  [2, 237, 300, 0.45, "data & logika", 115, -20],
  [2, 330, 470, 0, "tampilan", 85, 75],
  [3, 216, 600, 0.1, "uji beban", -90, 45],
  [3, 237, 135, 0.45, "uji alur", 90, -35],
].map(([st, x, y, z, text, dx, dy]) => {
  const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
  g.innerHTML = '<path/><circle r="3.5"/><text></text>';
  g.lastChild.textContent = text;
  svg.appendChild(g);
  return { st, p: new V(X(x), Y(y), z), dx, dy, g };
});
const tmp = new V(),
  topPos = new V(),
  topUp = new V(),
  center = new V(),
  chasePos = new V(),
  chaseLook = new V(),
  povEye = new V(),
  povLook = new V(),
  povUp = new V(),
  povRight = new V();
// POV kokpit: duduk di hidung pesawat, menghadap arah hidung menghadap
const povEyeLocal = new V(0, Y(150), 0),
  povLookLocal = new V(0, Y(65), 0),
  povUpLocal = new V(0, 0, 1),
  povRightLocal = new V(1, 0, 0),
  baseFov = cam.fov,
  povFov = 68;
let povOn = false;
const povBtn = document.getElementById("pov"),
  povVignette = document.getElementById("povVignette");
const povHint = document.getElementById("povHint"),
  touch = matchMedia("(pointer: coarse)").matches;
povHint.textContent = touch
  ? "Miringkan HP untuk melihat sekitar"
  : "Tahan Spasi: dorong mesin · Panah: lihat sekitar";
// giroskop: kemiringan HP relatif terhadap posisi saat POV dinyalakan
const gyro = new THREE.Vector2();
let gyro0 = null;
addEventListener("deviceorientation", (e) => {
  if (!povOn || e.beta == null) return;
  gyro0 ??= { b: e.beta, g: e.gamma };
  const c = (v) => Math.max(-0.6, Math.min(0.6, v));
  gyro.set(c((e.gamma - gyro0.g) / 50), c((e.beta - gyro0.b) / 50));
});
povBtn.onclick = () => {
  povOn = !povOn;
  povBtn.textContent = povOn ? "Keluar POV" : "POV kokpit";
  povBtn.setAttribute("aria-pressed", povOn);
  povVignette.classList.toggle("show", povOn);
  povHint.classList.toggle("show", povOn);
  window.povOn = povOn;
  cam.fov = povOn ? povFov : baseFov;
  cam.updateProjectionMatrix();
  gyro0 = null;
  gyro.set(0, 0);
  keys.clear();
  closeCard();
  if (povOn && touch && DeviceOrientationEvent?.requestPermission)
    DeviceOrientationEvent.requestPermission().catch(() => {});
};
document.getElementById("brief").onsubmit = (e) => {
  e.preventDefault();
  window.track?.("brief");
  const f = new FormData(e.target);
  const text = `Halo Synogi, saya mau konsultasi proyek.\nJenis: ${f.get("jenis")}\nPerkiraan waktu: ${f.get("waktu")}\nMasalahnya: ${f.get("masalah").trim()}`;
  window.open(
    `https://wa.me/6289646544043?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener",
  );
};
// kendali keyboard di POV: Spasi = dorong mesin, panah = menoleh
const keys = new Set(),
  keyLook = new THREE.Vector2();
let boost = 0;
const povKeys = ["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeCard();
  if (
    !povOn ||
    !povKeys.includes(e.code) ||
    e.target.closest?.("input,textarea,select")
  )
    return;
  e.preventDefault();
  keys.add(e.code);
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());

// kartu info bersama untuk titik pesawat dan satelit
const card = document.getElementById("infoCard"),
  cardTitle = card.querySelector("h3"),
  cardText = card.querySelector("p"),
  cardLink = card.querySelector("a");
function openCard(src, title, text, x, y, link) {
  card.dataset.src = src;
  cardTitle.textContent = title;
  cardText.textContent = text;
  cardLink.hidden = !link;
  if (link) {
    cardLink.textContent = link.label;
    cardLink.href = link.href;
  }
  card.hidden = false;
  const r = card.getBoundingClientRect();
  card.style.left =
    Math.max(12, Math.min(innerWidth - r.width - 12, x + 18)) + "px";
  card.style.top =
    Math.max(12, Math.min(innerHeight - r.height - 60, y - r.height / 2)) +
    "px";
}
function closeCard() {
  card.hidden = true;
  card.dataset.src = "";
}
card.querySelector("button").onclick = closeCard;

// titik info di bagian pesawat: [x, y piksel acuan, z, normal lokal, judul, isi]
const spotBox = document.getElementById("spots");
const spots = [
  [
    237,
    128,
    0.42,
    [0, 0, 1],
    "Kokpit · Rancangan",
    "Daftar fitur, alur kerja, dan rancangan layar disepakati dulu sebelum mulai koding.",
  ],
  [
    237,
    320,
    0.45,
    [0, 0, 1],
    "Ruang kargo · Data & logika",
    "Sistem internal seperti kasir, stok, laporan, dan integrasi antarsistem.",
  ],
  [
    395,
    485,
    -0.06,
    [0, 0, 1],
    "Sayap · Web & mobile",
    "Aplikasi dan dashboard web, plus aplikasi mobile untuk tim di lapangan.",
  ],
  [
    237,
    590,
    0.1,
    [0, -1, 0.4],
    "Mesin · Server & rilis",
    "Server, domain, data awal, dan pelatihan pengguna kami siapkan sampai sistemnya dipakai.",
  ],
].map(([x, y, z, n, title, text]) => {
  const b = document.createElement("button");
  b.className = "spot";
  b.setAttribute("aria-label", title);
  b.onclick = (e) => {
    e.stopPropagation();
    const r = b.getBoundingClientRect();
    openCard("spot", title, text, r.left + r.width / 2, r.top + r.height / 2);
  };
  spotBox.appendChild(b);
  return { p: new V(X(x), Y(y), z), n: new V(...n).normalize(), b };
});
sats.forEach((s) => {
  s.label = document.createElement("span");
  s.label.className = "satLabel mono";
  s.label.textContent = s.name;
  spotBox.appendChild(s.label);
});

// seret dengan mouse untuk memutar kamera mengelilingi pesawat saat di orbit
let canOrbit = false,
  drag = null,
  orbitYaw = 0,
  orbitPitch = 0,
  yawT = 0,
  pitchT = 0,
  lastDrag = -99;
const ray = new THREE.Raycaster(),
  ndc = new THREE.Vector2();
let hoverSat = null;
function pickSat(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, cam);
  const hits = ray.intersectObjects(
    sats.filter((s) => s.g.visible).map((s) => s.hit),
  );
  return hits.length ? sats.find((s) => s.hit === hits[0].object) : null;
}
const interactive = (el) =>
  el.closest?.("a,button,input,select,textarea,form,#infoCard,dl");
addEventListener("pointerdown", (e) => {
  if (interactive(e.target)) return;
  drag = {
    x: e.clientX,
    y: e.clientY,
    x0: e.clientX,
    y0: e.clientY,
    moved: false,
  };
});
addEventListener("pointermove", (e) => {
  if (drag && canOrbit && e.pointerType !== "touch") {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) {
      drag.moved = true;
      document.body.classList.add("dragging");
    }
    if (drag.moved) {
      yawT -= dx * 0.006;
      pitchT = Math.max(-0.45, Math.min(1.05, pitchT + dy * 0.004));
      lastDrag = t;
    }
  }
  if (!drag?.moved && e.pointerType === "mouse") {
    hoverSat = pickSat(e.clientX, e.clientY);
    document.body.classList.toggle("pointing", !!hoverSat);
  }
});
addEventListener("pointerup", (e) => {
  const d = drag;
  drag = null;
  document.body.classList.remove("dragging");
  if (!d || d.moved) return;
  const s = pickSat(e.clientX, e.clientY);
  if (s) {
    window.track?.("product", s.name);
    openCard(
      "sat",
      s.name,
      s.desc,
      e.clientX,
      e.clientY,
      s.url
        ? { label: `Kunjungi ${s.name}`, href: s.url }
        : {
            label: `Tanya soal ${s.name} via WhatsApp`,
            href: `https://wa.me/6289646544043?text=${encodeURIComponent(`Halo Synogi, saya mau tanya soal ${s.name}.`)}`,
          },
    );
  } else if (!card.hidden) closeCard();
});
// arahkan kursor ke nama produk di teks → satelitnya ikut menyala
const worksList = document.querySelector(".works dl");
const satOf = (e) => {
  const el = e.target.closest?.("dl > div");
  return el && sats[[...worksList.children].indexOf(el)];
};
worksList.addEventListener("pointerover", (e) => {
  const s = satOf(e);
  if (s) s.text = true;
});
worksList.addEventListener("pointerout", (e) => {
  const s = satOf(e);
  if (s) s.text = false;
});
// nama, deskripsi, dan tautan produk diambil dari admin; dua yang pertama jadi satelit
window.productsP?.then((list) => {
  if (!list) return;
  sats.forEach((s, i) => {
    const p = list[i];
    s.off = !p;
    if (!p) return;
    s.name = p.name;
    s.desc = p.descr ? p.descr + "." : "";
    s.url = p.url;
    s.label.textContent = p.name;
  });
});
const orbitAx = new V(),
  satPos = new V();

// screensaver: teks disembunyikan, kamera berkeliling, siang dan malam bergantian.
// Dibuka lewat tombol, atau otomatis setelah 90 detik tanpa aktivitas.
const IDLE_MS = 90000;
let saver = false,
  saverAt = 0,
  saverMix = 0,
  saverMouse = null,
  lastInput = performance.now();
function startSaver(fromButton) {
  if (povOn) povBtn.onclick();
  closeCard();
  saver = true;
  saverAt = performance.now();
  saverMouse = null;
  drag = null;
  hoverSat = null;
  document.body.classList.remove("pointing", "dragging");
  document.body.classList.add("saver");
  document.activeElement?.blur();
  if (fromButton)
    document.documentElement.requestFullscreen?.().catch(() => {});
}
function stopSaver() {
  saver = false;
  document.body.classList.remove("saver");
  // bungkus sudut putar supaya kamera kembali lewat jalan terpendek
  const turn = Math.round(orbitYaw / (2 * PI)) * 2 * PI;
  orbitYaw -= turn;
  yawT = 0;
  pitchT = 0;
  lastDrag = -99;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
document.getElementById("saver").onclick = () => startSaver(true);
for (const type of [
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
  "pointermove",
])
  addEventListener(
    type,
    (e) => {
      // pointermove tanpa perpindahan nyata (misalnya akibat layar penuh) diabaikan
      if (type === "pointermove") {
        saverMouse ??= [e.screenX, e.screenY];
        if (!saver) saverMouse = [e.screenX, e.screenY];
        else if (
          performance.now() - saverAt < 1200 ||
          Math.hypot(e.screenX - saverMouse[0], e.screenY - saverMouse[1]) < 30
        )
          return;
      }
      lastInput = performance.now();
      if (!saver) return;
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
      stopSaver();
    },
    { capture: true, passive: false },
  );
addEventListener("fullscreenchange", () => {
  if (
    saver &&
    !document.fullscreenElement &&
    performance.now() - saverAt > 1200
  )
    stopSaver();
});
setInterval(() => {
  const typing = document.activeElement?.matches?.("input,textarea,select");
  if (
    !saver &&
    !povOn &&
    !calm &&
    !typing &&
    !document.hidden &&
    performance.now() - lastInput > IDLE_MS
  )
    startSaver(false);
}, 5000);

// uji mesin: hitung mundur 3 detik lalu dorongan penuh 3,5 detik
const igniteBtn = document.getElementById("ignite"),
  countdown = document.getElementById("countdown");
let ignStart = 0,
  burn = 0;
igniteBtn.onclick = () => {
  if (ignStart) return;
  ignStart = performance.now();
  igniteBtn.disabled = true;
};
function ignition(dt) {
  let on = 0,
    label = "";
  if (ignStart) {
    const e = (performance.now() - ignStart) / 1000;
    if (sm < 2.5 || sm > 3.45 || e > 6.6) {
      ignStart = 0;
      igniteBtn.disabled = false;
    } else if (e < 3) label = String(Math.ceil(3 - e));
    else {
      on = 1;
      if (e < 4.2) label = "Menyala!";
    }
  }
  if (countdown.textContent !== label) countdown.textContent = label;
  burn += (on - burn) * Math.min(1, dt * 5);
  window.ignition = burn > 0.02;
  return burn;
}

const tele = document.getElementById("telemetry"),
  tAlt = document.getElementById("tAlt"),
  tSpd = document.getElementById("tSpd"),
  tStat = document.getElementById("tStat");
const num = new Intl.NumberFormat("id-ID");
const set = (el, v) => el.textContent !== v && (el.textContent = v);
// nilai telemetri mengikuti tahap peluncuran, bukan sekadar lurus terhadap scroll
const ALT = [
    [3.25, 0],
    [4, 28],
    [4.3, 46],
    [4.55, 113],
    [5, 408],
  ],
  SPD = [
    [3.25, 0],
    [4, 1600],
    [4.3, 5000],
    [4.55, 27000],
    [5, 27600],
  ];
function along(table, x) {
  let [x0, y0] = table[0];
  for (const [x1, y1] of table) {
    if (x <= x1)
      return x1 === x0
        ? y1
        : y0 + ((y1 - y0) * Math.max(0, x - x0)) / (x1 - x0);
    [x0, y0] = [x1, y1];
  }
  return y0;
}
function telemetry(fly) {
  const speed =
    fly > 0.001
      ? along(SPD, sm) + boost * 900 + Math.sin(t * 1.7) * 6 * fly
      : 0;
  set(tAlt, num.format(Math.round(along(ALT, sm))) + " km");
  set(tSpd, num.format(Math.max(0, Math.round(speed / 10) * 10)) + " km/j");
  set(
    tStat,
    ignStart && burn > 0.5
      ? "Uji mesin"
      : sm > 5.5
        ? "Mengorbit · sisi malam"
        : sm > 4.8
          ? "Mengorbit"
          : sm > 4.5
            ? "Pisah tangki"
            : sm > 4.2
              ? "Pisah roket pendorong"
              : fly > 0.02
                ? "Lepas landas"
                : ["Sketsa", "Dirancang", "Dirakit", "Siap uji", "Siap uji"][
                    Math.round(Math.max(0, Math.min(4, sm)))
                  ],
  );
}
function build(dt) {
  const w = innerWidth,
    h = innerHeight,
    m = w <= 760;
  // screensaver: tetap di orbit, bergantian siang (Karya) dan malam (Kontak) tiap 45 detik
  const night = Math.floor((performance.now() - saverAt) / 45000) % 2;
  sm +=
    ((saver ? 5 + night : scrollPos()) - sm) *
    Math.min(1, dt * (saver && sm > 4.5 ? 0.5 : 4));
  saverMix += ((saver ? 1 : 0) - saverMix) * Math.min(1, dt * 1.5);
  const draw = Math.min(1, t / 2.2),
    wire = ease((sm - 0.35) / 0.65),
    cut = ease((sm - 1.25) / 1.25),
    test = ease((sm - 2.6) / 0.4),
    fly = ease((sm - 3.25) / 0.75);
  const fire = ignition(dt);
  paperU.a.value = 1 - fly;
  paperU.d.value = Math.min(1, fire * 1.15);
  document.body.classList.toggle("night", fly > 0.5 || fire > 0.5);
  bloom.strength = 0.5 * Math.max(fly, fire);
  solidStars.visible = fly > 0.6;
  globe.visible = halo.visible = fly > 0.02;
  globe.position.copy(E_C);
  globe.position.y -= (1 - fly) * 260;
  halo.position.copy(globe.position);
  earthshine.intensity = 0.9 * fly;
  flameU.vac.value = ease((sm - 4.2) / 0.4);
  // malam orbit di bagian Kontak; arah matahari dalam ruang lokal Bumi untuk bayangan awan
  earthU.L.value
    .copy(sunDir)
    .lerp(nightL, ease((sm - 5.05) / 0.8))
    .normalize();
  earthU.Lo.value
    .copy(earthU.L.value)
    .applyQuaternion(globeInv.copy(globe.quaternion).invert());
  earthU.cu.value = (t * 0.0012) % 1;
  // rakit dari ekor ke hidung
  cutLocal.constant = -3.2 + cut * 6;
  inkMat.opacity = 1 - ease((sm - 2.2) / 0.5);
  meshMat.opacity = wire * (1 - ease((sm - 2.2) / 0.5)) * 0.75;
  inks.forEach((l) => {
    l.visible = inkMat.opacity > 0;
    const n = l.geometry.attributes.position?.count || 0;
    l.geometry.setDrawRange(0, Math.floor((n * draw) / 2) * 2);
  });
  wires.forEach((l) => (l.visible = meshMat.opacity > 0));
  // diam di meja gambar, bergerak setelah terbang
  rocket.position.multiplyScalar(fly);
  rocket.quaternion.slerp(basis, 1 - fly);
  // menanjak hampir tegak sambil berguling, lalu merebah saat mencapai orbit
  const asc = ease((sm - 3.5) / 0.5) * (1 - ease((sm - 4.2) / 0.6));
  rocket.quaternion
    .premultiply(roll.setFromAxisAngle(right, 1.2 * asc))
    .multiply(roll.setFromAxisAngle(Y1, 1.15 * asc));
  rocket.updateMatrixWorld();
  clip.copy(cutLocal).applyMatrix4(body.matrixWorld);
  boost += ((povOn && keys.has("Space") ? 1 : 0) - boost) * Math.min(1, dt * 3);
  // api mesin utama tetap menyala selama terbang
  const engine = fly;
  const thrust =
    Math.max(
      test * (0.16 + 0.05 * Math.sin(t * 9)) * (1 - fly),
      fire * (1 - fly),
      engine,
    ) +
    boost * 0.6 * fly;
  flames.forEach((f) => {
    f.visible = thrust > 0.01;
    f.scale.set(
      Math.min(1, thrust * 1.6),
      f.scale.y * thrust * (1 - 0.35 * fly),
      Math.min(1, thrust * 1.6),
    );
  });
  glow.intensity *= thrust;
  launchStack(thrust);
  window.shipThrust = thrust;
  // kamera: tampak atas (gambar teknik) menuju tampak belakang
  body.localToWorld(center.set(0, -0.35, 0));
  const d = m ? 27 : 17.5;
  topPos.copy(center).addScaledVector(up, d);
  topUp
    .copy(dir)
    .multiplyScalar(Math.cos(0.72))
    .addScaledVector(right, -Math.sin(0.72));
  chasePos.copy(home);
  chasePos.x += mouse.x * 1.2;
  chasePos.y -= mouse.y;
  chasePos
    .sub(center)
    .multiplyScalar(1 + 0.2 * asc)
    .add(center);
  // putar kamera hasil seret; kembali pelan ke posisi awal setelah 4 detik dilepas
  canOrbit = fly > 0.95 && !povOn && !saver;
  if (saver) {
    yawT += dt * 0.07;
    pitchT = -0.22 + Math.sin(t * 0.06) * 0.18;
  } else if (!canOrbit || (!drag?.moved && t - lastDrag > 4)) {
    yawT *= 1 - Math.min(1, dt * 0.8);
    pitchT *= 1 - Math.min(1, dt * 0.8);
  }
  orbitYaw += (yawT - orbitYaw) * Math.min(1, dt * 6);
  orbitPitch += (pitchT - orbitPitch) * Math.min(1, dt * 6);
  const orbitAmt = Math.min(1, Math.abs(orbitYaw) + Math.abs(orbitPitch));
  if (orbitAmt > 0.001) {
    tmp.copy(chasePos).sub(center).applyAxisAngle(Y1, orbitYaw);
    orbitAx.crossVectors(Y1, tmp).normalize();
    tmp.applyAxisAngle(orbitAx, orbitPitch);
    chasePos.copy(center).add(tmp);
  }
  if (povOn) {
    povEye.copy(povEyeLocal);
    body.localToWorld(povEye);
    povLook.copy(povLookLocal);
    body.localToWorld(povLook);
    povUp.copy(povUpLocal).transformDirection(body.matrixWorld);
    povRight.copy(povRightLocal).transformDirection(body.matrixWorld);
    // menoleh: mouse (kepala pilot), panah keyboard, dan kemiringan HP
    const kx =
        (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0),
      ky = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
    keyLook.x += (kx * 0.9 - keyLook.x) * Math.min(1, dt * 3);
    keyLook.y += (ky * 0.6 - keyLook.y) * Math.min(1, dt * 3);
    povLook
      .addScaledVector(povRight, (mouse.x + keyLook.x + gyro.x) * 1.1)
      .addScaledVector(povUp, -(mouse.y + keyLook.y + gyro.y) * 0.7);
    cam.position.copy(povEye);
    // getaran kokpit: cuma muncul sesekali, singkat dan sangat halus
    const jolt =
      Math.pow(Math.max(0, Math.sin(t * 0.17)), 48) * (0.003 + thrust * 0.006);
    cam.position.x += Math.sin(t * 37.1) * 0.5 * jolt;
    cam.position.y += Math.sin(t * 29.3) * 0.5 * jolt;
    cam.position.z += Math.sin(t * 41.7) * 0.5 * jolt;
    cam.up.copy(povUp);
    cam.lookAt(povLook);
    cam.clearViewOffset();
  } else {
    cam.position.lerpVectors(topPos, chasePos, fly);
    chaseLook.lerpVectors(center, look, fly * (1 - orbitAmt * 0.7));
    cam.up.lerpVectors(topUp, tmp.set(0, 1, 0), fly).normalize();
    cam.lookAt(chaseLook);
    cam.setViewOffset(
      w,
      h,
      m ? 0 : -w * (0.19 - 0.04 * fly) * (1 - saverMix),
      m ? h * 0.23 * (1 - saverMix) : 0,
      w,
      h,
    );
  }
  // uji mesin: kamera ikut bergetar (tidak untuk pengguna reduced-motion)
  if (fire > 0.02 && !calm) {
    cam.position.x += Math.sin(t * 47) * 0.05 * fire;
    cam.position.y += Math.sin(t * 61) * 0.05 * fire;
    cam.position.z += Math.sin(t * 53) * 0.05 * fire;
  }
  cam.updateMatrixWorld();
  updateSun(dt, fly);
  // pintu kargo membuka menjelang bagian Karya
  const open = ease((sm - 4.75) / 0.25) * (fly > 0.95 ? 1 : 0);
  bay.visible = open > 0.01;
  if (bay.visible) {
    for (const o of doors) o.hinge.rotation.y = o.s * open * 2.25;
    shoulder.rotation.set(-0.85 * open, 0, -0.55 * open);
    elbow.rotation.x = 1.5 * open;
    payload.scale.setScalar(Math.max(0.01, ease(open * 1.6 - 0.6)));
  }
  // stasiun melintas jauh di belakang
  station.visible = sm > 4.7 && fly > 0.95;
  if (station.visible) {
    const p = (t * 0.007 + 0.32) % 1;
    satPos
      .set((1.2 - p * 1.3) * 2 - 1, 1 - (m ? 0.3 : 0.16 + p * 0.02) * 2, 0.5)
      .unproject(refCam);
    satPos
      .sub(home)
      .normalize()
      .multiplyScalar(m ? 110 : 80)
      .add(home);
    station.position.copy(satPos);
    station.rotation.set(0.5, 0.45 + t * 0.01, 0.12);
  }
  // Bumi siang yang terang di layar membuat bintang tampak redup, seperti di kamera
  cam.getWorldDirection(tmp);
  toEarth.copy(globe.position).sub(cam.position);
  const gap =
    tmp.angleTo(toEarth) - Math.asin(Math.min(1, E_R / toEarth.length()));
  const seen = 1 - ease((gap - 0.12) / 0.4),
    day = 1 - ease((sm - 5.05) / 0.8),
    glare = seen * day * fly;
  starU.dim.value = 1 - 0.72 * glare;
  scene.backgroundIntensity = 1 - 0.68 * glare;
  telemetry(fly);
  if (sm > 5.5 && !reached) {
    reached = true;
    window.track?.("contact");
  }
  // anotasi menempel pada bagian pesawat
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  for (const n of notes) {
    const o = Math.max(0, 1 - Math.abs(sm - n.st) * 2.5);
    n.g.style.opacity = o;
    if (!o || m) continue;
    body.localToWorld(tmp.copy(n.p)).project(cam);
    const x = ((tmp.x + 1) / 2) * w,
      y = ((1 - tmp.y) / 2) * h,
      left = n.dx < 0;
    const len = n.g.lastChild.textContent.length * 7.3,
      ex = Math.min(
        w - len - 44,
        Math.max(w * 0.45 + (left ? len + 34 : 0), x + n.dx),
      ),
      ey = Math.min(h - 80, Math.max(80, y + n.dy));
    n.g.children[0].setAttribute(
      "d",
      `M${x} ${y}L${ex} ${ey}h${left ? -24 : 24}`,
    );
    n.g.children[1].setAttribute("cx", x);
    n.g.children[1].setAttribute("cy", y);
    const tx = n.g.children[2];
    tx.setAttribute("x", ex + (left ? -30 : 30));
    tx.setAttribute("y", ey + 4);
    tx.setAttribute("text-anchor", left ? "end" : "start");
  }
  // titik info: hanya bagian pesawat yang menghadap kamera
  const toScreen = (v) => [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  for (const s of spots) {
    body.localToWorld(satPos.copy(s.p));
    tmp.copy(s.n).transformDirection(body.matrixWorld);
    const show =
      canOrbit &&
      sm > 4.75 &&
      !(m && sm > 5.5) &&
      tmp.dot(orbitAx.copy(cam.position).sub(satPos)) > 0;
    s.b.classList.toggle("show", show);
    if (!show) continue;
    const [x, y] = toScreen(satPos.project(cam));
    s.b.style.transform = `translate(${x}px,${y}px)`;
  }
  if (!canOrbit && card.dataset.src === "spot") closeCard();
  // satelit produk: melintas pelan, berhenti saat disorot
  const satK = ease((sm - 4.65) / 0.3);
  for (const s of sats) {
    if (s.off) {
      s.g.visible = false;
      s.label.classList.remove("show");
      continue;
    }
    const lit = s === hoverSat || s.text;
    if (!lit) s.phase += dt * 0.004;
    s.hover += ((lit ? 1 : 0) - s.hover) * Math.min(1, dt * 6);
    const f = s.phase % 1,
      a = (f - 0.5) * 0.024,
      sc = satK * Math.pow(Math.sin(f * PI), 0.35);
    s.g.visible = sc > 0.01;
    s.label.classList.toggle(
      "show",
      s.g.visible && sc > 0.5 && !(m && sm > 5.5),
    );
    if (!s.g.visible) continue;
    s.g.position
      .copy(E_C)
      .addScaledVector(s.u, s.rad * Math.cos(a))
      .addScaledVector(s.w, s.rad * Math.sin(a));
    s.g.scale.setScalar(sc);
    s.g.lookAt(satPos.copy(s.g.position).add(sunDir));
    s.beacon.scale.setScalar(0.35 + s.hover * 0.9);
    s.beacon.material.opacity =
      0.45 +
      0.35 * Math.sin(t * 3 + s.phase * 40) * (1 - s.hover) +
      s.hover * 0.55;
    satPos.copy(s.g.position).project(cam);
    if (satPos.z > 1) s.label.classList.remove("show");
    const [x, y] = toScreen(satPos);
    s.label.style.transform = `translate(${x}px,${y + 26}px)`;
    s.label.classList.toggle("lit", lit);
  }
  const idx = Math.round(scrollPos());
  links.forEach((a, i) =>
    i === idx
      ? a.setAttribute("aria-current", "step")
      : a.removeAttribute("aria-current"),
  );
  if (sm < 4.6) {
    for (const b of objs) {
      scene.remove(b.o);
    }
    objs.length = 0;
  }
}
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(1, 1),
  small ? 0.4 : 0.5,
  0.4,
  1.6,
);
composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() {
  const w = innerWidth,
    h = innerHeight,
    a = w / h;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  composer.setPixelRatio(dpr);
  cam.aspect = a;
  cam.updateProjectionMatrix();
  heading(a < 1 ? 0.4 : 0.62);
  home.set(-0.6, 4.6, 11.5).multiplyScalar(a < 1 ? Math.min(1.9, 0.95 / a) : 1);
  placeSats(w, h, w <= 760);
}
addEventListener("resize", resize);
resize();
cam.position.copy(home);
const mouse = new THREE.Vector2();
addEventListener("pointermove", (e) =>
  mouse.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5),
);

let offset = 0,
  vel = 0,
  t = 0,
  last = performance.now();
const slow = calm ? 0.35 : 1,
  roll = new THREE.Quaternion(),
  Y1 = new V(0, 1, 0);
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05) * slow;
  last = now;
  t += dt;
  flameU.t.value = t;
  timers.forEach((m) => {
    m.t -= dt;
    if (m.t <= 0 && objs.length < 3 && m.run()) m.t = R(...m.every);
  });
  let target = 0;
  for (let i = objs.length - 1; i >= 0; i--) {
    const b = objs[i];
    b.age += dt;
    b.o.position.addScaledVector(b.v, dt);
    b.o.scale.setScalar(b.size * Math.min(1, 0.2 + b.age * 0.6));
    if (b.spin) {
      b.o.rotation.x += b.spin.x * dt;
      b.o.rotation.y += b.spin.y * dt;
      b.o.rotation.z += b.spin.z * dt;
    }
    const along = b.o.position.dot(dir),
      side = b.o.position.dot(right),
      clear = 2.3 + b.radius;
    if (b.lane && along > -6 && along < 28 && Math.abs(side) < clear)
      target = side > 0 ? side - clear : side + clear;
    if (along < -22) {
      scene.remove(b.o);
      b.o.traverse((c) => {
        c.geometry?.dispose();
      });
      objs.splice(i, 1);
    }
  }
  // pegas lembut untuk manuver menghindar
  const acc = (target - offset) * 2.2 - vel * 2.8;
  // RCS: semburan berlawanan arah percepatan, plus koreksi sikap kecil sesekali
  if (Math.random() < dt * 0.45)
    rcs[(Math.random() * rcs.length) | 0].until = t + R(0.08, 0.22);
  for (const r of rcs) {
    const push = r.side && acc * r.side < -0.1 && Math.sin(t * 26) > -0.35;
    const on = sm > 4.7 && (push || r.until > t) ? 1 : 0;
    r.k += (on - r.k) * Math.min(1, dt * 30);
    r.puffs.forEach((s, i) => {
      s.visible = r.k > 0.03;
      s.material.opacity = r.k * 0.7 * (1 - i / 7);
    });
  }
  vel += acc * dt;
  offset += vel * dt;
  rocket.position
    .copy(right)
    .multiplyScalar(offset + Math.sin(t * 0.31) * 0.25)
    .addScaledVector(up, Math.sin(t * 0.55) * 0.18);
  rocket.quaternion
    .copy(basis)
    .multiply(
      roll.setFromAxisAngle(Y1, vel * 0.22 + Math.sin(t * 0.27) * 0.09),
    );
  flames.forEach((f, i) =>
    f.scale.set(
      1,
      1 + Math.sin(t * (23 + i * 7)) * 0.04 + Math.sin(t * 3.1 + i) * 0.05,
      1,
    ),
  );
  glow.intensity = 3 + Math.sin(t * 27) * 0.5;
  globe.rotateOnWorldAxis(right, 0.0022 * dt);
  earthU.t.value = t;
  build(dt / slow);
  composer.render();
  window.ready = true;
}
renderer.setAnimationLoop(frame);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) renderer.setAnimationLoop(null);
  else {
    last = performance.now();
    renderer.setAnimationLoop(frame);
  }
});
