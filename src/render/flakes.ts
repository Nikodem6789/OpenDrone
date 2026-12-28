// Small things in the air close to you: snow on the mountain, dust in the canyon, pollen elsewhere. They also show how fast you fly.
import * as T from 'three';
import * as L from '../sim/layout';
import { SKY, look } from './look';

const BOX = 26;
export class Flakes {
  readonly mesh: T.Points; private drift = { value: new T.Vector3() };
  constructor(private most: number) {
    const id = L.MAP.id, r = L.rng(91), snow = id === 'peak', pos = Float32Array.from({ length: most * 3 }, () => r() * BOX), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('kind', new T.BufferAttribute(Float32Array.from({ length: most }, () => r()), 1));
    const { sunWay, sunTint, skyLow, skyHigh, haze, mist, clock } = look, tall = { value: 720 }, size = new T.Vector2(), c = new T.Color({ peak: 0xffffff, canyon: 0xd9a070, valley: 0xf4f0d0, city: 0xc8b8c0, island: 0xf4f6ee, works: 0xf6e2b8, house: 0xfaf6e4 }[id]);
    this.fall = snow ? 1.1 : 0.05; this.share = { peak: 1, canyon: 0.6, valley: 0.3, city: 0.18, island: 0.2, works: 0.7, house: 0.12 }[id];
    const m = new T.ShaderMaterial({
      uniforms: { sunWay, sunTint, skyLow, skyHigh, haze, mist, clock, drift: this.drift, tall, tint: { value: new T.Vector3(c.r, c.g, c.b) }, big: { value: snow ? 0.016 : 0.007 }, solid: { value: snow ? 0.85 : 0.42 } }, transparent: true, depthWrite: false, fog: false,
      vertexShader: /* glsl */`attribute float kind; uniform vec3 drift; uniform float clock, tall, big; varying float see;
        void main() { vec3 p = position + drift * (.8 + kind * .4) + vec3(sin(clock * (1.1 + kind) + kind * 40.), sin(clock * .7 + kind * 90.) * .4, cos(clock * (.9 + kind) + kind * 70.)) * .12;
          p = cameraPosition + mod(p - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)}; vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; float d = -v.z, px = big * (.6 + kind) * projectionMatrix[1][1] * tall * .5 / max(d, .05);
          see = smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX * 0.28).toFixed(1)}, length(p - cameraPosition)) * smoothstep(.25, .8, d) * min(1., px / 1.6); gl_PointSize = clamp(px, 1.6, 14.); }`,
      fragmentShader: /* glsl */`${SKY} uniform vec3 tint; uniform float solid; varying float see; void main() { float a = smoothstep(.5, .15, length(gl_PointCoord - .5)) * see * solid; if (a < .01) discard; gl_FragColor = vec4(tint * (sunTint * .75 + skyLow * .45), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new T.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.userData.moves = true; this.thin(most);
    this.mesh.onBeforeRender = (q) => { tall.value = q.getRenderTarget()?.height ?? q.getDrawingBufferSize(size).y; };
  }
  private fall: number; private share: number;
  thin(count: number) { this.mesh.geometry.setDrawRange(0, Math.min(this.most, Math.round(count * this.share))); }
  update(dt: number, wind: T.Vector3) { const d = this.drift.value; d.addScaledVector(wind, dt * 0.85); d.y -= this.fall * dt; for (const k of ['x', 'y', 'z'] as const) d[k] %= BOX * 50; }
}
