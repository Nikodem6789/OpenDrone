// Lamps you can see from kilometres away: small glowing dots that never get smaller than a few pixels.
import * as T from 'three';
import { SKY, look } from './look';
import type { V3 } from './tools';

export interface Lamp {
  at: V3; color: number; /** Size of the glow in metres. */ size: number;
  /** The way it shines. Leave it out for a lamp that shines all round. */ way?: V3;
  /** Lamps of one group are switched together. */ group?: number;
  /** Runway approach lamp: white seen from above this angle in radians, red from below. */ slope?: number;
}
export class Lamps {
  readonly mesh: T.Points;
  /** Brightness of each group, 0 is off. */
  readonly power = new Float32Array(6).fill(1);
  constructor(list: Lamp[]) {
    const g = new T.BufferGeometry(), c = new T.Color(), put = (name: string, k: number, f: (q: Lamp) => number[]) => g.setAttribute(name, new T.Float32BufferAttribute(list.flatMap(f), k));
    put('position', 3, (q) => q.at); put('tint', 3, (q) => { c.set(q.color); return [c.r, c.g, c.b]; }); put('way', 3, (q) => q.way ?? [0, 0, 0]); put('info', 3, (q) => [q.size, q.group ?? 0, q.slope ?? 0]);
    const { sunWay, sunTint, skyLow, skyHigh, haze, mist } = look, tall = { value: 720 }, size = new T.Vector2();
    const m = new T.ShaderMaterial({
      uniforms: { sunWay, sunTint, skyLow, skyHigh, haze, mist, power: { value: this.power }, tall }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
      vertexShader: /* glsl */`attribute vec3 tint, way, info; uniform float power[6]; uniform float tall; uniform vec2 haze; varying vec3 glow;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.); vec3 to = cameraPosition - w.xyz; float d = length(to); to /= d; float k = power[int(info.y + .5)];
          if (dot(way, way) > .1) k *= pow(max(dot(normalize(mat3(modelMatrix) * way), to), 0.), 6.) * 2.4 + .02;
          vec3 c = tint; if (info.z > 0.) c = asin(clamp(to.y, -1., 1.)) > info.z ? vec3(1., .93, .8) : vec3(1., .05, .03);
          gl_Position = projectionMatrix * viewMatrix * w; float px = info.x * (.6 + .4 * min(k, 2.)) * projectionMatrix[1][1] * tall * .5 / max(gl_Position.w, .1), least = 3.2;
          k *= min(1., pow(px / least, .55)) * exp(-pow(d / haze.x, 1.55) * .55) * exp(-d * haze.y); gl_PointSize = clamp(px, least, 110.);
          glow = c * k; if (k < .004) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: /* glsl */`varying vec3 glow; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - r); vec3 c = glow * (a * a * .5 + smoothstep(.42, .1, r) * 1.6); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new T.Points(g, m); this.mesh.renderOrder = 6; this.mesh.userData.moves = true; this.mesh.frustumCulled = false;
    this.mesh.onBeforeRender = (r) => { tall.value = r.getRenderTarget()?.height ?? r.getDrawingBufferSize(size).y; };
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as T.Material).dispose(); }
}
/** The white trail behind a plane high up: a flat band that always turns its side to you. It gets wider and thinner with age. */
export function contrail(length: number, wide: number): T.Mesh {
  const n = 40, pos: number[] = [], idx: number[] = []; for (let i = 0; i <= n; i++) { pos.push(-1, 0, i / n, 1, 0, i / n); if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const { sunWay, sunTint, skyLow, skyHigh, haze, mist, clock } = look;
  const m = new T.ShaderMaterial({
    uniforms: { sunWay, sunTint, skyLow, skyHigh, haze, mist, clock, reach: { value: length }, wide: { value: wide }, shown: { value: 1 } }, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
    vertexShader: /* glsl */`uniform float reach, wide; varying vec2 at; varying vec3 off;
      void main() { float t = position.z; vec3 a = (modelMatrix * vec4(0., 0., t * reach, 1.)).xyz, dir = normalize(mat3(modelMatrix) * vec3(0., 0., 1.)), see = normalize(a - cameraPosition), side = normalize(cross(dir, see));
        at = vec2(position.x, t); vec3 w = a + side * position.x * wide * (.14 + .86 * pow(t, .6)); off = w - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: /* glsl */`${SKY} varying vec2 at; varying vec3 off; uniform float reach, shown;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      void main() { float t = at.y, twin = mix(exp(-pow((abs(at.x) - .5) * 3.6, 2.)), exp(-at.x * at.x * 2.6), smoothstep(.04, .3, t)), lump = n(vec2(at.x * 2., t * reach * .012)) * .6 + n(vec2(at.x * 5., t * reach * .04)) * .4;
        float a = twin * smoothstep(.004, .02, t) * pow(1. - t, 1.5) * mix(1., .35 + lump, smoothstep(.02, .3, t)) * smoothstep(1., .75, abs(at.x)); if (a < .004) discard;
        float d = length(off); vec3 v = off / d; vec3 c = sunTint * sunTint * (1.05 + .5 * pow(max(dot(v, sunWay), 0.), 8.)) * .8 + skyHigh * .25; gl_FragColor = vec4(c, a * .85 * shown * exp(-pow(d / (haze.x * 2.6), 2.)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3; o.userData.moves = true; return o;
}
