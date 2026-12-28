// How each drone is set up in the workshop. Everything stays in this browser.
import type { CraftId } from './sim/craft';
import { craftOf, type Craft } from './sim/craft';
import { stock, tidy, tuned, type Build, type Builds } from './sim/tune';
import { load, save } from './store';

const builds = load<Builds>('opendrone.builds', {});
export const buildOf = (id: CraftId): Build => tidy(builds[id]);
export const saveBuild = (id: CraftId, b: Build) => { builds[id] = tidy(b); save('opendrone.builds', builds); };
/** The drone as it leaves the workshop. */
export const myCraft = (id: CraftId): Craft => tuned(craftOf(id), buildOf(id));
export { stock };
