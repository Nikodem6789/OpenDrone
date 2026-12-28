// What every material in the world has in common: haze that glows towards the sun, the shadows of the clouds,
// and shadows far away from the drone, which are worked out once per map because the sun does not move.
import * as T from 'three';
import { CLOUD_TILE } from '../sim/clouds';

const blank = new T.DataTexture(new Uint8Array([0]), 1, 1, T.RedFormat); blank.needsUpdate = true;
const lit = new T.DepthTexture(1, 1); lit.compareFunction = T.LessEqualCompare;
/** Shared by reference, so changing a value here changes it everywhere. */
export const look = {
  sunWay: { value: new T.Vector3(0, 1, 0) }, sunTint: { value: new T.Vector3(1, 1, 1) },
  skyLow: { value: new T.Vector3() }, skyHigh: { value: new T.Vector3() },
  /** Distance at which the haze gets thick, and how much mist there is when you are in a cloud. */
  haze: { value: new T.Vector2(1500, 0) }, mist: { value: new T.Vector3(0.9, 0.92, 0.95) },
  cloudMap: { value: blank as T.Texture }, /** drift x, drift z, height, darkness */ cloudAt: { value: new T.Vector4(0, 0, 300, 0) },
  farMap: { value: lit as T.Texture }, farMat: { value: new T.Matrix4() }, farOn: { value: 0 },
  clock: { value: 0 }, breeze: { value: 1 },
};
/** What dress() was given, so the same look can be put on a simpler material. */
export const dressOf = (m: T.Material) => m.userData.dress as { o: Dress; before: T.Material['onBeforeCompile'] | null } | undefined;
export const noShade = () => { look.farMap.value = lit; look.farOn.value = 0; };

/** The colour of the clear sky in a direction. Haze uses the same function, so the horizon has no edge. */
export const SKY = /* glsl */`
  uniform vec3 sunWay, sunTint, skyLow, skyHigh, mist; uniform vec2 haze;
  vec3 skyColor(vec3 v) {
    float y = max(v.y, 0.), a = max(dot(v, sunWay), 0.);
    vec3 c = mix(skyLow, skyHigh, pow(y, .5));
    c = mix(c, skyLow * 1.12 + .03, exp(-y * 9.) * .55);                      // the pale band above the horizon
    return c + sunTint * sunTint * (pow(a, 7.) * .13 + pow(a, 64.) * .22);
  }
  vec3 inHaze(vec3 c, vec3 way, float dist, float height) {
    float thin = exp(-max(height, 0.) / 420.), f = 1. - exp(-pow(dist / haze.x, 1.55) * thin);
    c = mix(c, skyColor(normalize(vec3(way.x, max(way.y, .0) * .4 + .015, way.z))), f);
    return mix(c, mist, 1. - exp(-dist * haze.y));
  }`;

/** Sky, haze and sunlight for materials with their own shader, such as water. They have no sharp shadows near the drone. */
const share = (near: boolean) => /* glsl */`
  ${SKY}
  #define CLOUDS ${(1 / CLOUD_TILE).toFixed(8)}
  varying vec3 worldAt; uniform sampler2D cloudMap; uniform vec4 cloudAt; uniform highp sampler2DShadow farMap; uniform mat4 farMat; uniform float farOn;
  /** Share of the sunlight that reaches this point past the clouds and the far away shadows. */
  float sunShare() {
    vec2 up = worldAt.xz + sunWay.xz / max(sunWay.y, .2) * max(cloudAt.z - worldAt.y, 0.);
    float s = 1. - cloudAt.w * texture2D(cloudMap, (up - cloudAt.xy) * CLOUDS + .5).r;
    if (farOn > .5${near ? ' && receiveShadow' : ''}) {
      vec3 q = (farMat * vec4(worldAt, 1.)).xyz; float mine = 1.;
      #if ${near ? 'defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0' : '0'}
        vec2 e = abs(vDirectionalShadowCoord[0].xy - .5) * 2.; mine = smoothstep(.84, .97, max(e.x, e.y)); // near the drone the sharp shadows take over
      #endif
      if (mine > 0. && q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) {
        vec2 t = vec2(FAR_TEXEL); float f = 0.;
        #ifdef FAR_SOFT
          f = (texture(farMap, vec3(q.xy + t * vec2(-.6, -.6), q.z)) + texture(farMap, vec3(q.xy + t * vec2(.6, -.6), q.z)) + texture(farMap, vec3(q.xy + t * vec2(-.6, .6), q.z)) + texture(farMap, vec3(q.xy + t * vec2(.6, .6), q.z))) * .25;
        #else
          f = texture(farMap, vec3(q.xy, q.z));
        #endif
        s *= mix(1., f, mine);
      }
    }
    return s;
  }`;
export const SHADE = `#define FAR_TEXEL .0004\n${share(false)}`;

export interface Dress {
  /** Metres that the top moves in the wind. */ sway?: number;
  /** Extra shader code, run after the shared part. */ vertex?: [string, string][]; fragment?: [string, string][]; head?: string; vhead?: string; uniforms?: Record<string, { value: unknown }>; key?: string;
}
let soft = true, texel = 1 / 4096;
/** Set before the world is built: softer far shadows cost three more reads per pixel. */
export function shadowStyle(size: number, isSoft: boolean) { texel = 1 / size; soft = isSoft; }

/** Adds the shared light and haze to a material, and anything special it needs itself. */
export function dress<M extends T.Material>(m: M, o: Dress = {}): M {
  if (m.userData.dress) return m;
  const fine = texel, gentle = soft, before = Object.hasOwn(m, 'onBeforeCompile') ? m.onBeforeCompile : null; m.userData.dress = { o, before };
  m.onBeforeCompile = (q, r) => {
    before?.call(m, q, r);
    const { sunWay, sunTint, skyLow, skyHigh, haze, mist, cloudMap, cloudAt, farMap, farMat, farOn, clock, breeze } = look;
    Object.assign(q.uniforms, { sunWay, sunTint, skyLow, skyHigh, haze, mist, cloudMap, cloudAt, farMap, farMat, farOn, clock, breeze }, o.uniforms);
    const at = '#include <project_vertex>', wind = o.sway ? `{ vec3 w0 = vec3(0.);
        #ifdef USE_INSTANCING
          w0 = instanceMatrix[3].xyz;
        #endif
        float lean = max(position.y, 0.), k = lean * lean * ${o.sway.toFixed(3)} * breeze, a = clock * 1.4 + w0.x * .07 + w0.z * .09;
        transformed.x += (sin(a) + sin(a * 2.7 + position.z * 3.) * .35) * k; transformed.z += (cos(a * .8 + 1.) + sin(a * 3.1 + position.x * 3.) * .3) * k; }\n` : '';
    q.vertexShader = q.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 worldAt; uniform float clock, breeze;\n${o.vhead ?? ''}`).replace(at, `${wind}${at}
      { vec4 w = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        worldAt = (modelMatrix * w).xyz; }`);
    q.fragmentShader = q.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n#define FAR_TEXEL ${fine.toFixed(8)}\n${gentle ? '#define FAR_SOFT' : ''}\nuniform float clock;\n${share(true)}\n${o.head ?? ''}`)
      .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunShare();'))
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n{ vec3 off = worldAt - cameraPosition; float d = length(off); gl_FragColor.rgb = inHaze(gl_FragColor.rgb, off / d, d, min(cameraPosition.y, worldAt.y)); }')
      .replace('#include <fog_fragment>', '');
    for (const [a, b] of o.vertex ?? []) q.vertexShader = q.vertexShader.replace(a, b);
    for (const [a, b] of o.fragment ?? []) q.fragmentShader = q.fragmentShader.replace(a, b);
  };
  const key = `${o.key ?? ''}|${o.sway ?? 0}|${fine}|${gentle}|${before ?? ''}`; m.customProgramCacheKey = () => key;
  return m;
}

/** Frees the graphics memory of everything under an object. If something else still uses a part of it, that part is simply sent to the graphics chip again. */
export function free(root: T.Object3D) {
  root.traverse((o) => {
    const m = o as T.Mesh; if (!m.geometry) return; m.geometry.dispose(); if ((o as T.InstancedMesh).isInstancedMesh) (o as T.InstancedMesh).dispose();
    for (const q of [m.material].flat()) { if (!(q instanceof T.ShaderMaterial)) for (const v of Object.values(q)) if (v instanceof T.Texture) v.dispose(); q.dispose(); }
  });
}
