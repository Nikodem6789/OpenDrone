// Picks what to draw for an event.
import type { Mission } from '../sim/mission';
import { Race } from '../sim/race';
import type { Detail } from '../quality';
import { RaceView, type MissionView } from './course';

export function viewOf(m: Mission, d: Detail, size: number): MissionView | null {
  if (m instanceof Race) return new RaceView(m, d.samples > 0 ? 22 : 12, size); return null;
}
