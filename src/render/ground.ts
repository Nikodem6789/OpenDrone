// The land and the water. The land you see is exactly the ground the drone hits, plus far hills you cannot reach.
import * as T from 'three';
import * as L from '../sim/layout';
import { dress, look, SHADE } from './look';
import { canvasTexture, noiseTile } from './tools';

/** Paints level bands of rock on anything steep, so cliffs look layered. */
export function strata<Q extends T.MeshStandardMaterial>(m: Q): Q {
  m.onBeforeCompile = (q) => {
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 rockP; varying float rockN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nrockP = position; rockN = normal.y;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 rockP; varying float rockN;
      float rh(float p){ return fract(sin(p*91.7)*4375.5); }
      float rn(float p){ float i=floor(p),f=fract(p); return mix(rh(i),rh(i+1.),smoothstep(.0,1.,f)); }`).replace('#include <color_fragment>', `#include <color_fragment>
      { float w = sin(rockP.x*.11)*.5+sin(rockP.z*.13+1.)*.5+sin(rockP.x*.4+rockP.z*.33)*.18, y = rockP.y+w, k = smoothstep(.93,.6,abs(rockN));
        float b = rn(y*.42)*.55+rn(y*1.7)*.3+rn(y*6.)*.15, up = rn((rockP.x+rockP.z)*.9+y*.12)*rn((rockP.x-rockP.z)*.37);
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.5,.36,.32), vec3(1.42,1.3,1.18), smoothstep(.25,.72,b))*(.82+.36*up), k); }`);
  };
  return m;
}
/** Red sandstone in layers, or snow with rock showing on the steep parts. */
function bareGround(id: string, x: number, z: number, y: number, slope: number, out: T.Color) {
  const f = L.noise(x / 6, z / 6);
  if (id === 'canyon') {
    const band = L.noise(3, (y + L.noise(x / 30, z / 30) * 5) / 2.6), wall = L.smooth(0.35, 1.1, slope);
    out.setRGB(0.66, 0.4, 0.24).lerp(new T.Color(0.74, 0.5, 0.31), L.fbm(x / 40, z / 40));
    out.lerp(new T.Color(0.42, 0.16, 0.09).lerp(new T.Color(0.72, 0.36, 0.2), band), wall * 0.92);
  } else {
    out.setRGB(0.66, 0.73, 0.83).lerp(new T.Color(0.86, 0.89, 0.93), L.fbm(x / 30, z / 30));
    out.lerp(new T.Color(0.2, 0.21, 0.24), L.smooth(0.46, 0.82, slope + (f - 0.5) * 0.45 + (L.noise(x / 17, z / 17) - 0.5) * 0.35));
  }
  return out.multiplyScalar((id === 'peak' ? 1.18 : 1) * (0.86 + f * 0.14 + L.noise(x / 2.7, z / 2.7) * 0.08));
}
const slopeAt = (x: number, z: number) => Math.hypot(L.terrain(x + 2, z) - L.terrain(x - 2, z), L.terrain(x, z + 2) - L.terrain(x, z - 2)) / 4;
/** Picks a natural-looking ground colour. The minimap uses it too. */
export function groundColor(x: number, z: number, y: number, out: T.Color, slope = slopeAt(x, z)) {
  const id = L.MAP.id; if (id === 'canyon' || id === 'peak') return bareGround(id, x, z, y, slope, out);
  const n = L.fbm(x / 34, z / 34), f = L.noise(x / 6, z / 6);
  out.setRGB(0.20 + n * 0.13, 0.33 + n * 0.13, 0.12 + n * 0.06);
  if (n > 0.55) out.lerp(new T.Color(0.52, 0.49, 0.26), (n - 0.55) * 1.6);
  // Farm fields: a soft patchwork away from the training field.
  const u = x * 0.96 + z * 0.28 + L.noise(x / 60, z / 60) * 7, w = z * 0.96 - x * 0.28 + L.noise(x / 60 + 9, z / 60) * 7;
  const far = id !== 'valley' ? 0 : L.smooth(175, 215, Math.hypot(x, z)) * (1 - L.smooth(14, 34, y)), fi = Math.floor(u / 74), fj = Math.floor(w / 58), kind = L.noise(fi * 5.37 + 40.5, fj * 7.13 + 40.5);
  if (far > 0) {
    const row = 0.94 + 0.06 * Math.sin((kind > 0.5 ? u : w) * 1.15), edge = Math.min(u / 74 - fi, fi + 1 - u / 74, (w / 58 - fj) * 0.8, (fj + 1 - w / 58) * 0.8) < 0.022;
    const field = edge ? new T.Color(0.14, 0.22, 0.09) : kind < 0.36 ? new T.Color(0.55, 0.47, 0.22) : kind < 0.47 ? new T.Color(0.36, 0.27, 0.17) : kind < 0.62 ? new T.Color(0.25, 0.39, 0.13) : new T.Color(0.31, 0.42, 0.17);
    out.lerp(field.multiplyScalar(edge ? 1 : row), far * 0.72);
  }
  if (id === 'city') { const paved = (1 - L.smooth(240, 268, Math.abs(x))) * L.smooth(-450, -425, z) * (1 - L.smooth(-52, -44, z)); if (paved > 0) out.lerp(new T.Color(0.36, 0.36, 0.38), paved); }
  if (id === 'island') { out.multiplyScalar(0.92); const sand = 1 - L.smooth(2.6, 3.7, y + f * 0.8); if (sand > 0) out.lerp(new T.Color(0.8, 0.7, 0.5), sand); }
  const hill = L.smooth(14, 60, y); if (hill > 0 && id !== 'island') out.lerp(new T.Color(0.17, 0.26, 0.11), hill * 0.55 * L.smooth(0.3, 0.62, L.fbm(x / 95 + 20, z / 95)));
  const rock = id === 'island' ? L.smooth(22, 48, y + f * 14) : Math.max(L.smooth(88, 128, y + f * 20) * 0.8, L.smooth(0.55, 0.95, slope + f * 0.2));
  if (rock > 0) out.lerp(new T.Color(0.42, 0.41, 0.39), rock);
  const d = L.lakeD(x, z); if (d < 1.13) out.lerp(new T.Color(0.68, 0.61, 0.44), 1 - L.smooth(1.03, 1.13, d));
  return out.multiplyScalar(0.78 + f * 0.24 + L.noise(x / 2.7, z / 2.7) * 0.2);
}

/** Close-up detail that the coarse ground colours cannot hold: grain, patches, small bumps, snow sparkle. */
function detail(m: T.MeshStandardMaterial, surface: number) {
  const id = L.MAP.id, green = id !== 'canyon' && id !== 'peak';
  const colour = green ? 'c *= mix(vec3(.66, .74, .62), vec3(1.3, 1.24, 1.12), a.r * .55 + b.r * .45); c = mix(c, c * vec3(1.22, 1.02, .7), smoothstep(.6, .95, w.r) * .5); c *= .78 + .44 * mix(.5, a.g, near);'
    : id === 'canyon' ? 'c *= mix(vec3(.74, .7, .68), vec3(1.24, 1.2, 1.16), a.r * .5 + b.r * .5); c *= .8 + .4 * mix(.5, a.g, near);'
      : 'float drift = texture2D(grain, vec2(p.x * .9 + p.y * .43, p.y * .9 - p.x * .43) * vec2(.05, .012)).g; c *= mix(vec3(.8, .85, .93), vec3(1.07, 1.06, 1.03), b.r * .45 + w.r * .3 + drift * .25); c *= .94 + .12 * mix(.5, a.g, near);';
  return dress(m, {
    key: `ground${id}${surface}`, uniforms: { grain: { value: noiseTile() } }, head: 'uniform sampler2D grain; vec2 lean; float near; float glitter;',
    fragment: [['#include <map_fragment>', T.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;', 'diffuseColor *= mix(vec4(vec3(AVERAGE), 1.), sampledDiffuseColor, exp(-distance(cameraPosition, worldAt) * .012));'.replace('AVERAGE', id === 'peak' ? '.72' : '.49'))], ['#include <color_fragment>', `#include <color_fragment>
      { vec2 p = worldAt.xz; float d = distance(cameraPosition, worldAt); near = exp(-d * .018); vec4 w = texture2D(grain, p.yx * vec2(.0031, -.0027)), b = mix(texture2D(grain, mat2(.8, .6, -.6, .8) * p * .0173 + .31), texture2D(grain, mat2(.28, .96, -.96, .28) * p * .0071), .55);
        ${surface ? 'vec4 a = mix(vec4(.5), texture2D(grain, mat2(.6, .8, -.8, .6) * p * .163), exp(-d * .011));' : 'vec4 a = b;'} vec3 c = diffuseColor.rgb; ${colour} diffuseColor.rgb = c;
        lean = (b.ba - .5) * ${(id === 'peak' ? 0.34 : 0.2).toFixed(2)} * exp(-d * .012)${surface ? ` + (a.ba - .5) * ${(id === 'peak' ? 0.42 : 0.6).toFixed(2)} * near` : ''};
        glitter = ${id === 'peak' && surface > 1 ? 'step(.993, fract(sin(dot(floor(p * 38.), vec2(12.99, 78.23))) * 43758.5 + dot(normalize(cameraPosition - worldAt), vec3(3.1, 1.7, 2.3)))) * exp(-d * .09)' : '0.'}; }`],
      ...(surface ? [['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * vec3(-lean.x, 0., -lean.y));'] as [string, string]] : []),
      ...(id === 'peak' && surface > 1 ? [['#include <opaque_fragment>', 'outgoingLight += vec3(1.6) * glitter * sunShare();\n#include <opaque_fragment>'] as [string, string]] : [])],
  });
}

/** Height of the land you can only look at. Close to the edge it continues the real map. */
export function beyond(x: number, z: number) {
  const m = L.MAP, r = Math.hypot(x, z);
  if (m.sea) { let y = -9; for (const [a, b, h, w] of [[-2300, -1500, 210, 420], [-1750, -1900, 120, 300], [2600, -900, 150, 380], [900, 3000, 190, 520], [3300, 1900, 260, 560], [-3400, 1300, 170, 420]]) y = Math.max(y, -9 + (h + 9) * Math.exp(-(((x - a) / w) ** 2) - ((z - b) / (w * 0.7)) ** 2) * (0.7 + 0.6 * L.fbm(x / 210, z / 210))); return y; }
  const tall = { valley: 330, city: 260, canyon: 190, island: 0, peak: 620, works: 280, house: 240 }[m.id], k = L.smooth(1150, 3600, r), ridge = 1 - Math.abs(L.fbm(x / 880 + 11, z / 880 + 5) * 2 - 1);
  return m.height(x, z) * (1 - k * 0.4) + k * tall * ridge * (1 - 0.55 * (m.low?.(x, z) ?? 0)) * (0.55 + 0.6 * L.fbm(x / 300, z / 300)) - 3 * (1 - L.smooth(1100, 1400, r));
}

export interface Land { land: T.Mesh[]; far: T.Mesh; water: T.Mesh | null }
export function buildLand(surface: 0 | 1 | 2): Land {
  const n = L.CELLS, N = n + 1, S = L.WORLD * 1.35, pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), col = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), c = new T.Color(), q = new T.Vector3();
  const at = (i: number, j: number, k: number) => pos[(Math.max(0, Math.min(n, j)) * N + Math.max(0, Math.min(n, i))) * 3 + k];
  for (let j = 0, v = 0; j < N; j++) for (let i = 0; i < N; i++, v++) { const x = L.AXIS[i] + L.BEND[j], z = L.AXIS[j]; pos[v * 3] = x; pos[v * 3 + 1] = L.terrain(x, z); pos[v * 3 + 2] = z; uv[v * 2] = x / S; uv[v * 2 + 1] = z / S; }
  for (let j = 0, v = 0; j < N; j++) for (let i = 0; i < N; i++, v++) {
    const ax = at(i + 1, j, 0) - at(i - 1, j, 0), ay = at(i + 1, j, 1) - at(i - 1, j, 1), az = at(i + 1, j, 2) - at(i - 1, j, 2), bx = at(i, j + 1, 0) - at(i, j - 1, 0), by = at(i, j + 1, 1) - at(i, j - 1, 1), bz = at(i, j + 1, 2) - at(i, j - 1, 2);
    q.set(by * az - bz * ay, bz * ax - bx * az, bx * ay - by * ax).normalize(); nor[v * 3] = q.x; nor[v * 3 + 1] = q.y; nor[v * 3 + 2] = q.z;
    groundColor(pos[v * 3], pos[v * 3 + 2], pos[v * 3 + 1], c, Math.sqrt(1 - q.y * q.y) / Math.max(0.1, q.y)).toArray(col, v * 3);
  }
  const grain = canvasTexture(512, 512, (g) => {
    const r = L.rng(3); g.fillStyle = '#c9c9c4'; g.fillRect(0, 0, 512, 512); const stones = L.MAP.id === 'canyon', snow = L.MAP.id === 'peak';
    for (let i = 0; i < (snow ? 5000 : 15000); i++) { // short overlapping blades, wrapped so the tile has no seams
      const v = (snow ? 195 : 120) + r() * (snow ? 60 : 130), x = r() * 512, y = r() * 512, dx = (r() - 0.5) * (stones ? 5 : 7), dy = stones || snow ? (r() - 0.5) * 5 : -3 - r() * 7; g.strokeStyle = `rgba(${v * 0.98},${v},${v * (snow ? 1 : 0.88)},.5)`; g.lineWidth = (stones ? 1.6 : 0.8) + r() * (stones ? 2.6 : 1.3);
      for (const ox of x < 8 ? [0, 512] : x > 504 ? [0, -512] : [0]) for (const oy of y < 11 ? [0, 512] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + dx, y + oy + dy); g.stroke(); }
    }
  }, [520, 520]);
  const make = (map: T.Texture | null) => { const m = new T.MeshStandardMaterial({ vertexColors: true, map, roughness: L.MAP.id === 'peak' ? 0.82 : 1 }); return detail(L.MAP.id === 'canyon' ? strata(m) : m, map ? surface : 0); };
  const mat = make(grain), shared = { position: new T.BufferAttribute(pos, 3), normal: new T.BufferAttribute(nor, 3), color: new T.BufferAttribute(col, 3), uv: new T.BufferAttribute(uv, 2) }, land: T.Mesh[] = [], P = 30;
  for (let b = 0; b < n; b += P) for (let a = 0; a < n; a += P) { // squares of ground, so the ones behind you are not drawn
    const idx = new Uint32Array(P * P * 6), box = new T.Box3(); let k = 0;
    for (let j = b; j < b + P; j++) for (let i = a; i < a + P; i++) { const v = j * N + i; idx[k++] = v; idx[k++] = v + N; idx[k++] = v + 1; idx[k++] = v + N; idx[k++] = v + N + 1; idx[k++] = v + 1; }
    for (let j = b; j <= b + P; j++) for (let i = a; i <= a + P; i++) box.expandByPoint(q.set(at(i, j, 0), at(i, j, 1), at(i, j, 2)));
    const g = new T.BufferGeometry(); for (const [name, w] of Object.entries(shared)) g.setAttribute(name, w); g.setIndex(new T.BufferAttribute(idx, 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new T.Sphere());
    const o = new T.Mesh(g, mat); o.receiveShadow = true; o.castShadow = true; o.userData.ground = true; land.push(o);
  }

  // Hills on the horizon: a coarse ring around the map, with a hole where the real ground is.
  const R = [1096, 1150, 1240, 1370, 1540, 1760, 2040, 2400, 2850, 3400, 4100, 5000, 6200], K = 128, fp: number[] = [], fc: number[] = [], fi: number[] = [];
  R.forEach((r, j) => { for (let i = 0; i <= K; i++) { // square close to the map, round further out
    const w = (i / K) * Math.PI * 2, u = Math.cos(w), v = Math.sin(w), sq = 1 / Math.max(Math.abs(u), Math.abs(v)), s = r * (1 + (sq - 1) * (1 - L.smooth(0, 4, j))), x = u * s, z = v * s, y = beyond(x, z); fp.push(x, y, z);
    groundColor(x, z, Math.min(y, 150), c, 0.25 + 0.5 * L.smooth(160, 420, y)); if (y > 330 && L.MAP.id !== 'canyon') c.lerp(new T.Color(0.86, 0.89, 0.94), L.smooth(330, 460, y)); fc.push(c.r, c.g, c.b);
    if (j && i) { const e = j * (K + 1) + i; fi.push(e - K - 2, e - K - 1, e - 1, e - K - 1, e, e - 1); }
  } });
  const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(fp, 3)); fg.setAttribute('color', new T.Float32BufferAttribute(fc, 3)); fg.setIndex(fi); fg.computeVertexNormals();
  const far = new T.Mesh(fg, make(null)); far.frustumCulled = false; far.receiveShadow = false;
  return { land, far, water: L.MAP.lake || L.MAP.sea ? buildWater(surface) : null };
}

/** Waves that catch the light, a colour that follows the depth, foam at the shore, and the sky with its clouds as a mirror image. */
function buildWater(surface: 0 | 1 | 2): T.Mesh {
  const k = L.MAP.look, lake = L.MAP.lake, sea = L.MAP.sea, cx = lake?.x ?? 0, cz = lake?.z ?? 0, hw = lake ? lake.rx * 1.16 : 620, hd = lake ? lake.rz * 1.16 : 620, n = 192, deep = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) deep[j * n + i] = Math.max(0, Math.min(255, (L.WATER_Y - L.terrain(cx + ((i + 0.5) / n * 2 - 1) * hw, cz + ((j + 0.5) / n * 2 - 1) * hd)) * 32));
  const depth = new T.DataTexture(deep, n, n, T.RedFormat); depth.magFilter = depth.minFilter = T.LinearFilter; depth.needsUpdate = true;
  const waves = canvasTexture(256, 256, (q) => {
    const img = q.createImageData(256, 256), P = 8, w = (x: number, y: number) => { let v = 0; for (let e = 1; e <= 5; e++) v += Math.sin((x * e + y * (e % 2 ? e + 1 : -e)) * ((Math.PI * 2) / 256) * (P / 4) + e * 1.7 + Math.sin(((x * (e % 3) + y) * Math.PI * 4) / 256)) / e; return v; };
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; img.data[i] = 128 + (w(x + 1, y) - w(x - 1, y)) * 60; img.data[i + 1] = 128 + (w(x, y + 1) - w(x, y - 1)) * 60; img.data[i + 2] = 128 + w(x, y) * 45; img.data[i + 3] = 255; }
    q.putImageData(img, 0, 0);
  }, [1, 1]); waves.colorSpace = T.NoColorSpace;
  const { sunWay, sunTint, skyLow, skyHigh, haze, mist, cloudMap, cloudAt, farMap, farMat, farOn, clock, breeze } = look, c = new T.Color(k.water), light = new T.Color(k.sun), sky = new T.Color(k.ambient[0]);
  const m = new T.ShaderMaterial({
    transparent: true, fog: false, defines: { SURFACE: surface, ...(sea ? { SEA: 1 } : {}) },
    uniforms: { sunWay, sunTint, skyLow, skyHigh, haze, mist, cloudMap, cloudAt, farMap, farMat, farOn, clock, breeze, waves: { value: waves }, depth: { value: depth }, area: { value: new T.Vector4(cx, cz, hw, hd) }, body: { value: new T.Vector3(c.r, c.g, c.b) }, sun: { value: new T.Vector3(light.r, light.g, light.b).multiplyScalar(k.sunPower) }, sky: { value: new T.Vector3(sky.r, sky.g, sky.b).multiplyScalar(k.ambient[2]) }, grain: { value: noiseTile() } },
    vertexShader: 'varying vec3 worldAt; void main() { vec4 w = modelMatrix * vec4(position, 1.); worldAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`
      ${SHADE}
      uniform float clock, breeze; uniform sampler2D waves, depth, grain; uniform vec4 area; uniform vec3 body, sun, sky;
      void main() {
        vec3 off = worldAt - cameraPosition; float d = length(off); vec3 v = off / d; vec2 p = worldAt.xz; float t = clock * (.6 + breeze * .4);
        vec2 q = (p - area.xy) / area.zw; float deep = max(abs(q.x), abs(q.y)) < 1. ? texture2D(depth, q * .5 + .5).r * 8. : 8.;
        vec4 a = texture2D(waves, p * .047 + vec2(t * .019, t * .012)); vec2 w = (a.xy - .5) * .9;
        #if SURFACE > 0
          vec4 b = texture2D(waves, p.yx * .0113 - vec2(t * .006, -t * .0045)); w += (b.xy - .5) * 1.1; w += (texture2D(waves, p * .21 + vec2(-t * .05, t * .06)).xy - .5) * .8 * exp(-d * .03);
        #endif
        w *= (.16 + .1 * breeze) * mix(1., .35, smoothstep(60., 900., d)); vec3 n = normalize(vec3(-w.x, 1., -w.y));
        float share = sunShare(), f = .02 + .98 * pow(1. - max(dot(-v, n), 0.), 5.); vec3 r = reflect(v, n); r.y = abs(r.y) + .01;
        vec3 mirror = skyColor(r);
        #if SURFACE > 0
          vec2 hit = p + r.xz / r.y * (cloudAt.z + 60.); float cl = texture2D(cloudMap, (hit - cloudAt.xy) * CLOUDS + .5).r; mirror = mix(mirror, sky * .8 + sun * .12, cl * .75 * smoothstep(.04, .3, r.y));
        #endif
        vec3 shallow = mix(body, vec3(.36, .72, .66), .55), c = mix(shallow, body, smoothstep(0., 4.5, deep)) * (sky * .5 + sun * .27 * share * max(sunWay.y, 0.));
        c += shallow * sun * .05 * share * pow(max(dot(v, sunWay), 0.), 3.) * smoothstep(.0, .3, -w.x);       // light shining through the crests
        c = mix(c, mirror, f); c += sun * share * (pow(max(dot(r, sunWay), 0.), 420.) * 9. + pow(max(dot(r, sunWay), 0.), 40.) * .16);
        float edge = smoothstep(.75, .0, deep + (a.z - .5) * .9 + sin(clock * .8 + p.x * .11 + p.y * .07) * .16) * smoothstep(-.05, .1, deep), white = edge * smoothstep(.35, .7, texture2D(grain, p * .16 + w).g);
        #ifdef SEA
          #if SURFACE > 0
            white = max(white, smoothstep(.79, .93, a.z * .55 + b.z * .6) * .35 * smoothstep(.6, 1.6, breeze));
          #endif
        #endif
        c = mix(c, (sky * .55 + sun * .3 * share) * .92, white * .85); float see = mix(.5, .97, smoothstep(0., 3.4, deep)); see = max(max(see, white), f);
        gl_FragColor = vec4(inHaze(c, v, d, min(cameraPosition.y, worldAt.y)), see);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  m.addEventListener('dispose', () => { waves.dispose(); depth.dispose(); });
  const g = sea ? new T.RingGeometry(0.001, 6400, 48, 8).rotateX(-Math.PI / 2) : new T.CircleGeometry(1, 64).rotateX(-Math.PI / 2), o = new T.Mesh(g, m);
  if (lake) o.scale.set(lake.rx * 1.12, 1, lake.rz * 1.12); o.position.set(cx, L.WATER_Y, cz); o.renderOrder = 1; o.userData.water = true; return o;
}
