// Moving air: gusts that travel with the wind, calmer air near the ground, lift on the side of a hill that faces the wind and sinking air behind it.
import { Vector3 } from 'three';
import { terrain } from './layout';
import { noise } from './noise';

/** Smooth noise around zero, about -1 to 1. */
const wave = (a: number, b: number) => (noise(a, b) - 0.5) * 2;
const heading = (t: number) => 0.7 + Math.sin(t * 0.02) * 0.5;
/**
 * speed: the wind chosen in the settings, in m/s. rough: extra turbulence, 0 to 1, for example close to walls or behind a plane.
 * wind gets the steady part, gust what changes from second to second.
 */
export function blow(wind: Vector3, gust: Vector3, t: number, p: { x: number; y: number; z: number }, agl: number, speed: number, rough: number) {
  const a = heading(t), sx = Math.sin(a), sz = Math.cos(a), k = 0.72 + Math.min(1, Math.max(0, agl) / 70) * 0.42, v = speed * k;
  wind.set(sx * v, 0, sz * v);
  if (speed > 0.2) { const e = 9, slope = ((terrain(p.x + sx * e, p.z + sz * e) - terrain(p.x - sx * e, p.z - sz * e)) / (2 * e)) * Math.exp(-Math.max(0, agl) / 38); wind.y = Math.max(-0.45, Math.min(0.45, slope)) * v; }
  // The pattern drifts past with the wind, so two drones in different places feel different gusts.
  const u = (p.x * sx + p.z * sz) / 26 - (t * Math.max(1.5, v)) / 26, w = (p.x * sz - p.z * sx) / 26, g = speed * 0.32 + rough * 5;
  gust.set(wave(u, w) + wave(u * 2.7 + 9, w * 2.7) * 0.6, (wave(u * 1.7 + 40, w * 1.7) + wave(u * 4 + 70, w * 4) * 0.5) * 0.45, wave(u + 90, w + 17) + wave(u * 2.7 + 33, w * 2.7 + 61) * 0.6).multiplyScalar(g);
  if (rough > 0) gust.add(new Vector3(wave(t * 5.1, 3), wave(t * 6.3, 7) * 0.8, wave(t * 5.7, 11)).multiplyScalar(rough * 4));
}
