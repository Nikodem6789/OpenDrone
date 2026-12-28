// Puts the picture on the screen. Strong devices get glow around bright things and soft shade in corners, others draw straight to the screen.
import * as T from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Detail } from '../quality';

const VERT = 'varying vec2 at, vAt; void main() { at = vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>, more: T.ShaderMaterialParameters = {}) => new FullScreenQuad(new T.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more }));
const LEVELS = 5;

export class Stage {
  private main: T.WebGLRenderTarget | null = null; private glow: T.WebGLRenderTarget[] = []; private dark: T.WebGLRenderTarget | null = null;
  private size = new T.Vector2(); private made = '';
  private down = pass(`varying vec2 at; uniform sampler2D map; uniform vec2 px; uniform float first;
    vec3 g(vec2 o) { vec3 c = texture2D(map, at + o * px).rgb; return first > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .25) : c; }
    void main() { vec3 c = g(vec2(0.)) * .125 + (g(vec2(-2., -2.)) + g(vec2(2., -2.)) + g(vec2(-2., 2.)) + g(vec2(2., 2.))) * .03125 + (g(vec2(0., -2.)) + g(vec2(0., 2.)) + g(vec2(-2., 0.)) + g(vec2(2., 0.))) * .0625
      + (g(vec2(-1., -1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.)) + g(vec2(1., 1.))) * .125; gl_FragColor = vec4(min(c, vec3(60.)), 1.); }`, { map: { value: null }, px: { value: new T.Vector2() }, first: { value: 0 } });
  private up = pass(`varying vec2 at; uniform sampler2D map; uniform vec2 px; vec3 g(float x, float y) { return texture2D(map, at + vec2(x, y) * px).rgb; }
    void main() { gl_FragColor = vec4((g(0., 0.) * 4. + (g(-1., 0.) + g(1., 0.) + g(0., -1.) + g(0., 1.)) * 2. + g(-1., -1.) + g(1., -1.) + g(-1., 1.) + g(1., 1.)) / 16., .72); }`, { map: { value: null }, px: { value: new T.Vector2() } }, { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.SrcAlphaFactor, blendEquation: T.AddEquation });
  // Shade in corners: how much of the room above each spot is taken by things close to it.
  // It always reads the middle of a pixel. Between two pixels, rounding would choose one of them row by row, which draws stripes on slopes.
  private shade = pass(`varying vec2 at; uniform highp sampler2D depth; uniform vec2 size, lens, range, side;
    vec3 spot(ivec2 i) { float d = texelFetch(depth, clamp(i, ivec2(0), ivec2(size) - 1), 0).r, z = range.x * range.y / (range.y * (1. - d) + range.x * d); return vec3(((vec2(i) + .5) / size * 2. - 1. + side) * lens * z, -z); }
    void main() { ivec2 c = ivec2(at * size); if (texelFetch(depth, c, 0).r >= .99999) { gl_FragColor = vec4(1.); return; } vec3 p = spot(c), l = p - spot(c - ivec2(1, 0)), r = spot(c + ivec2(1, 0)) - p, d = p - spot(c - ivec2(0, 1)), u = spot(c + ivec2(0, 1)) - p;
      vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u)); float z = -p.z, reach = clamp(z * .05, .25, 2.6), wide = min(reach / lens.y / z * .5, .12) * size.y, blur = .01 + z * .0012 + z * z * 1.2e-5, a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, o = 0.;
      for (int i = 0; i < 12; i++) { float q = (float(i) + .5) / 12., w = a + float(i) * 2.399963; vec3 v = spot(c + ivec2(round(vec2(cos(w), sin(w)) * wide * sqrt(q)))) - p; float s = dot(v, v); o += max(0., dot(v, n) - blur) / (s + .02) * smoothstep(reach * reach * 1.6, 0., s); }
      gl_FragColor = vec4(vec3(mix(1., max(0., 1. - o * reach * .19), exp(-z / 170.))), 1.); }`, { depth: { value: null }, size: { value: new T.Vector2() }, lens: { value: new T.Vector2() }, range: { value: new T.Vector2() }, side: { value: new T.Vector2() } });
  private last = pass(`varying vec2 vAt; uniform sampler2D map, glow, dark; uniform vec2 dpx; uniform float amount, shade, wide, bend, heat;
    // heat: a thermal picture. Things that give off warmth are drawn far brighter than anything the sun can light up.
    vec3 warm(float t) { vec3 c = mix(vec3(.02, .01, .07), vec3(.27, .06, .42), smoothstep(0., .34, t)); c = mix(c, vec3(.93, .36, .13), smoothstep(.34, .62, t)); c = mix(c, vec3(1., .82, .22), smoothstep(.62, .84, t)); return mix(c, vec3(1., 1., .94), smoothstep(.84, 1., t)); }
    // bend: the wide lens of an FPV camera pushes the edges outwards.
    #define at seen
    void main() { vec2 seen = vAt; if (bend > 0.) { vec2 o = (vAt - .5) * vec2(wide, 1.); float r = dot(o, o), far = (wide * wide + 1.) * .25; seen = .5 + (vAt - .5) * (1. + bend * r) / (1. + bend * far); }
      vec4 t = texture2D(map, at); vec3 c = t.rgb;
      if (shade > .0) { float a = 0.; for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) a += texture2D(dark, at + (vec2(float(x), float(y)) - 1.) * dpx * 1.3).r; c *= mix(1., a / 9., shade); }
      if (heat > .5) { float s = dot(c, vec3(.2126, .7152, .0722)), h = dot(texture2D(glow, at).rgb, vec3(.33)) * amount, t = s > 6. ? 1. : min(.98, .1 + .34 * s / (s + .4) + h * .6); gl_FragColor = vec4(warm(t) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .03, 1.); return; }
      c = mix(c, texture2D(glow, at).rgb, amount); float l = dot(c, vec3(.2126, .7152, .0722)); c = max(vec3(0.), mix(vec3(l), c, 1.07));
      vec2 v = (at - .5) * vec2(wide, 1.); c *= 1. - .22 * smoothstep(.45, 1.25, length(v)); gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb, smoothstep(0., 1., gl_FragColor.rgb), .13) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }`, { map: { value: null }, glow: { value: null }, dark: { value: null }, dpx: { value: new T.Vector2() }, amount: { value: 0.07 }, shade: { value: 0 }, wide: { value: 1.7 }, bend: { value: 0 }, heat: { value: 0 } });

  /** smooth: the screen itself already smooths edges, which was decided when the page opened. */
  constructor(private renderer: T.WebGLRenderer, private smooth: boolean) {}
  /** Whether this device can hold colours brighter than white in a picture, which the glow needs. */
  get able() { return this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float'); }

  private prepare(d: Detail) {
    const s = this.renderer.getDrawingBufferSize(this.size), key = `${s.x}x${s.y}.${d.samples}.${d.effects}`; if (key === this.made) return; this.free(); this.made = key;
    const half = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false } as const;
    this.main = new T.WebGLRenderTarget(s.x, s.y, { ...half, depthBuffer: true, samples: d.samples }); if (d.effects > 1) { this.main.depthTexture = new T.DepthTexture(s.x, s.y, T.UnsignedIntType); this.dark = new T.WebGLRenderTarget(Math.ceil(s.x / 2), Math.ceil(s.y / 2), { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false }); }
    if (d.effects) for (let i = 1; i <= LEVELS; i++) this.glow.push(new T.WebGLRenderTarget(Math.max(2, s.x >> i), Math.max(2, s.y >> i), half));
  }
  private free() { this.main?.depthTexture?.dispose(); this.main?.dispose(); this.dark?.dispose(); for (const g of this.glow) g.dispose(); this.main = this.dark = null; this.glow = []; this.made = ''; }

  render(scene: T.Scene, camera: T.PerspectiveCamera, d: Detail, bend = 0, heat = false) {
    const r = this.renderer; if ((!heat && !d.effects && (this.smooth || !d.samples)) || !this.able) { if (this.main) this.free(); r.render(scene, camera); return; }
    this.prepare(d); const main = this.main!, U = (q: FullScreenQuad) => (q.material as T.ShaderMaterial).uniforms;
    r.setRenderTarget(main); r.render(scene, camera);
    const end = U(this.last); end.map.value = main.texture; end.amount.value = 0; end.shade.value = 0; end.wide.value = this.size.x / this.size.y; end.bend.value = d.effects ? bend : 0; end.heat.value = heat ? 1 : 0;
    if (this.dark) { const u = U(this.shade); const e = camera.projectionMatrix.elements; u.depth.value = main.depthTexture; u.size.value.copy(this.size); u.lens.value.set(1 / e[0], 1 / e[5]); u.range.value.set(camera.near, camera.far); u.side.value.set(e[8], e[9]); r.setRenderTarget(this.dark); this.shade.render(r); end.dark.value = this.dark.texture; end.dpx.value.set(2 / this.size.x, 2 / this.size.y); end.shade.value = 0.85; }
    if (this.glow.length) {
      let from = main.texture, w = this.size.x, h = this.size.y; const a = U(this.down), b = U(this.up);
      this.glow.forEach((g, i) => { a.map.value = from; a.px.value.set(1 / w, 1 / h); a.first.value = i ? 0 : 1; r.setRenderTarget(g); this.down.render(r); from = g.texture; w = g.width; h = g.height; });
      const auto = r.autoClear; r.autoClear = false; for (let i = this.glow.length - 1; i > 0; i--) { const g = this.glow[i]; b.map.value = g.texture; b.px.value.set(1 / g.width, 1 / g.height); r.setRenderTarget(this.glow[i - 1]); this.up.render(r); } r.autoClear = auto;
      end.glow.value = this.glow[0].texture; end.amount.value = 0.075;
    }
    r.setRenderTarget(null); this.last.render(r);
  }
}
