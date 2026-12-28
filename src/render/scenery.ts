// Picks what to draw for an event.
import type { Mission } from '../sim/mission';
import { Race } from '../sim/race';
import type { Detail } from '../quality';
import { Builder } from '../sim/build';
import type { Object3D } from 'three';
import { BuildView, RaceView, type MissionView } from './course';

/** finish: gives new things the light and haze of the map. */
export function viewOf(m: Mission, d: Detail, size: number, finish: (o: Object3D) => void): MissionView | null {
  if (m instanceof Builder) return new BuildView(m, finish);
  if (m instanceof Race) return new RaceView(m, d.samples > 0 ? 22 : 12, size); return null;
}
