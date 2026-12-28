// Picks what to draw for an event.
import type { Mission } from '../sim/mission';
import type { Event } from '../sim/events';
import { Job } from '../sim/jobs';
import { floorAt } from '../sim/track';
import { jobView } from './jobs';
import { School } from '../sim/school';
import { SchoolView } from './school';
import { Race } from '../sim/race';
import type { Detail } from '../quality';
import { Builder } from '../sim/build';
import type { Object3D } from 'three';
import { BuildView, RaceView, type MissionView } from './course';

/** finish: gives new things the light and haze of the map. */
export function viewOf(m: Mission, d: Detail, size: number, finish: (o: Object3D) => void, e: Event): MissionView | null {
  if (m instanceof Job) return jobView(m, d.samples > 0 ? 22 : 12, d.samples === 0, e.kind === 'job' ? (e.spec as object) : {}, floorAt);
  if (m instanceof School) return new SchoolView(m);
  if (m instanceof Builder) return new BuildView(m, finish);
  if (m instanceof Race) return new RaceView(m, d.samples > 0 ? 22 : 12, size); return null;
}
