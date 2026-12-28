// Draws the clouds from src/sim/clouds.ts. Each puff is a card that always faces you, but its light is mixed from
// six pictures made ahead of time (see tools/puffs.py), so it is shaded like a solid piece of cloud from every side.
import * as T from 'three';
import { CLOUD_TILE, around, type Cloud, type Puff } from '../sim/clouds';
import { SKY, look } from './look';
import puffsA from './clouds/puffs-a.webp';
import puffsB from './clouds/puffs-b.webp';

const picture = (url: string) => { const t = new T.TextureLoader().load(url); t.colorSpace = T.NoColorSpace; t.anisotropy = 2; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; return t; };
let sheets: [T.Texture, T.Texture] | null = null;

interface Item { cloud: Cloud; puff: Puff }
export class CloudView {
  readonly mesh: T.Mesh;
  readonly drift = { x: 0, z: 0 };
  private items: Item[]; private order: Uint32Array; private far: Float32Array; private shown = 0; private last = new T.Vector3(1e9, 0, 0); private age = 9;
  private place: T.InstancedBufferAttribute; private kind: T.InstancedBufferAttribute; private low: T.InstancedBufferAttribute; private out: T.InstancedBufferAttribute; private geo: T.InstancedBufferGeometry;

  constructor(private clouds: Cloud[], share: number, tint: { sky: T.Color; ground: T.Color; sun: T.Color; power: number }) {
    sheets ??= [picture(puffsA), picture(puffsB)];
    // With a smaller share the small puffs go first, so the clouds keep their shape.
    this.items = clouds.flatMap((cloud) => [...cloud.puffs].sort((a, b) => b.r - a.r).slice(0, Math.max(4, Math.ceil(cloud.puffs.length * share))).map((puff) => ({ cloud, puff })));
    const n = this.items.length; this.order = new Uint32Array(n).map((_, i) => i); this.far = new Float32Array(n);
    const g = (this.geo = new T.InstancedBufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.kind = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.low = new T.InstancedBufferAttribute(new Float32Array(n), 1); this.low.setUsage(T.DynamicDrawUsage); g.setAttribute('low', this.low); this.out = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); this.out.setUsage(T.DynamicDrawUsage); g.setAttribute('outward', this.out); this.place.setUsage(T.DynamicDrawUsage); this.kind.setUsage(T.DynamicDrawUsage); g.setAttribute('place', this.place); g.setAttribute('kind', this.kind);
    const { sunWay, sunTint, skyLow, skyHigh, haze, mist } = look, v = (c: T.Color) => ({ value: new T.Vector3(c.r, c.g, c.b) }), grow = 1 + (1 - share) * 0.28;
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
      uniforms: { sunWay, sunTint, skyLow, skyHigh, haze, mist, a: { value: sheets[0] }, b: { value: sheets[1] }, sky: v(tint.sky), ground: v(tint.ground), sun: v(tint.sun.clone().multiplyScalar(tint.power)), grow: { value: grow } },
      vertexShader: /* glsl */`
        attribute vec4 place, kind; attribute vec3 outward; attribute float low; uniform float grow; varying float edge; uniform vec3 sunWay; varying vec2 at; varying vec3 light, up, off; varying vec4 info;
        void main() {
          vec3 f = normalize(cameraPosition - place.xyz), r = normalize(cross(vec3(0., 1., 0.), f) + vec3(1e-4, 0., 0.)), u = cross(f, r);
          float s = sin(kind.w), c = cos(kind.w); vec3 R = r * c + u * s, U = u * c - r * s;
          vec2 p = position.xy; if (kind.z < 0.) { R = -R; }                       // half of the puffs are mirrored
          vec3 w = place.xyz + (R * p.x + U * p.y) * place.w * grow; off = w - cameraPosition; edge = dot(outward, R) * p.x + dot(outward, U) * p.y;
          light = vec3(dot(sunWay, R), dot(sunWay, U), dot(sunWay, f)); up = vec3(R.y, U.y, f.y);
          float k = abs(kind.z) - 1.; at = (vec2(mod(k, 4.), 1. - floor(k / 4.)) + p * .496 + .5) * vec2(.25, .5);
          float d = length(cameraPosition - place.xyz);
          info = vec4(kind.x, kind.y, smoothstep(${(CLOUD_TILE * 0.5).toFixed(1)}, ${(CLOUD_TILE * 0.4).toFixed(1)}, length(off.xz)) * smoothstep(.25, 1.15, d / place.w), (w.y - low) / place.w);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
        }`,
      fragmentShader: /* glsl */`
        ${SKY}
        uniform sampler2D a, b; uniform vec3 sky, ground, sun; varying vec2 at; varying vec3 light, up, off; varying vec4 info; varying float edge;
        float mixLight(vec4 p, vec4 q, vec3 l) { l = normalize(l); vec3 s = l * l, f = step(0., l); return dot(p.rgb, s * f) + dot(q.rgb, s * (1. - f)); }
        void main() {
          vec4 p = texture2D(a, at); float see = p.a * info.z * smoothstep(-.12, .2, info.w + (p.g - .5) * .12); if (see < .004) discard; vec4 q = texture2D(b, at);
          float d = length(off), toSun = max(dot(off / d, sunWay), 0.);
          float rim = smoothstep(-.1, .42, edge), behind = smoothstep(.1, .95, -light.z), direct = mixLight(p, q, light) * mix(1., .12 + .88 * rim, behind), above = mixLight(p, q, up), below = mixLight(p, q, -up);
          vec3 c = sun * mix(direct, direct * direct * 1.3, .5) * 1.25 * mix(.2, 1., info.x);
          c += sky * above * mix(.5, 1., info.y) + ground * below * mix(.55, .1, info.y);
          float veil = pow(toSun, 5.); c += mix(sky, sun * .35, .35) * (.16 + .2 * veil) * mix(.55, 1., p.g);              // light that found its way through
          c += sun * veil * (1. - p.a) * rim * mix(.5, 1.3, info.x) * 1.2;                                        // the outer edge glows in front of the sun
          gl_FragColor = vec4(inHaze(c, off / d, d * .55, 0.), see);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.userData.moves = true;
  }
  /** Switches part of the puffs off while flying, without building anything new. */
  thin(share: number) { this.limit = share; this.age = 9; }
  private limit = 1;

  update(eye: T.Vector3, dt: number, wind: { x: number; z: number }) {
    this.drift.x = around(this.drift.x + wind.x * dt); this.drift.z = around(this.drift.z + wind.z * dt); look.cloudAt.value.x = this.drift.x; look.cloudAt.value.y = this.drift.z;
    this.age += dt; if (this.age < 0.12 && this.last.distanceToSquared(eye) < 9) return; this.age = 0; this.last.copy(eye);
    const n = Math.floor(this.items.length * this.limit), far = this.far; let k = 0;
    for (let i = 0; i < n; i++) {
      const { cloud, puff } = this.items[i], x = around(cloud.x + this.drift.x - eye.x) + puff.x, z = around(cloud.z + this.drift.z - eye.z) + puff.z, d = x * x + z * z + (puff.y - eye.y) ** 2;
      far[i] = d; if (d < (CLOUD_TILE * 0.52) ** 2) this.order[k++] = i;
    }
    const list = this.order.subarray(0, k).sort((p, q) => far[q] - far[p]), P = this.place.array as Float32Array, K = this.kind.array as Float32Array, F = this.low.array as Float32Array, U = this.out.array as Float32Array;
    for (let j = 0; j < k; j++) {
      const { cloud, puff } = this.items[list[j]], o = j * 4; P[o] = around(cloud.x + this.drift.x - eye.x) + puff.x + eye.x; P[o + 1] = puff.y; P[o + 2] = around(cloud.z + this.drift.z - eye.z) + puff.z + eye.z; P[o + 3] = puff.r * 1.32;
      // Puffs at the flat bottom may only turn a little, so their own light stays the right way up.
      K[o] = puff.lit; K[o + 1] = puff.high; K[o + 2] = ((puff.kind % 8) + 1) * (puff.kind > 7 ? -1 : 1); K[o + 3] = ((puff.kind * 1.7 + puff.x) % 1) * 0.9; F[j] = cloud.base; U[j * 3] = puff.out[0]; U[j * 3 + 1] = puff.out[1]; U[j * 3 + 2] = puff.out[2];
    }
    this.shown = k; this.geo.instanceCount = k; this.place.clearUpdateRanges(); this.kind.clearUpdateRanges(); this.place.addUpdateRange(0, k * 4); this.kind.addUpdateRange(0, k * 4); this.low.clearUpdateRanges(); this.low.addUpdateRange(0, k); this.out.clearUpdateRanges(); this.out.addUpdateRange(0, k * 3); this.out.needsUpdate = true; this.place.needsUpdate = this.kind.needsUpdate = this.low.needsUpdate = true;
  }
  get count() { return this.shown; }

  /** A map of how much sun each spot under the clouds loses. */
  shade(size = 512): T.DataTexture {
    const px = new Float32Array(size * size), k = size / CLOUD_TILE;
    for (const c of this.clouds) for (const p of c.puffs) {
      const cx = (c.x + p.x + CLOUD_TILE / 2) * k, cz = (c.z + p.z + CLOUD_TILE / 2) * k, r = p.r * k * 1.05, n = Math.ceil(r) + 1;
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const x = Math.floor(cx) + i, y = Math.floor(cz) + j, d = Math.hypot(x + 0.5 - cx, y + 0.5 - cz) / r; if (d >= 1) continue;
        px[(((y % size) + size) % size) * size + (((x % size) + size) % size)] += (1 - d * d) * 0.85;
      }
    }
    const t = new T.DataTexture(Uint8Array.from(px, (v) => Math.round(255 * (1 - Math.exp(-v * 1.35)))), size, size, T.RedFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  dispose() { this.geo.dispose(); (this.mesh.material as T.Material).dispose(); }
}
