export type ZoneId = 'airfield' | 'town' | 'event' | 'restricted' | 'emergency' | 'park';
export type Zone = { id: ZoneId; name: string; x: number; z: number } & (
  | { shape: 'circle'; r: number }
  | { shape: 'rect'; hw: number; hd: number });

export const CIRCLE = (x: number, z: number, r: number) => ({ shape: 'circle' as const, x, z, r });

/** Signed horizontal distance to the zone edge; negative means inside. */
export function zoneDistance(q: Zone, x: number, z: number): number {
  if (q.shape === 'circle') return Math.hypot(x - q.x, z - q.z) - q.r;
  const dx = Math.abs(x - q.x) - q.hw, dz = Math.abs(z - q.z) - q.hd;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}
export const inZone = (q: Zone, x: number, z: number, pad = 0) => zoneDistance(q, x, z) < pad;
