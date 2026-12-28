// What is flown next: your choices from the home screen, or an event that brings its own map, drone and game along without touching those choices.
import type { Event } from './sim/events';
import type { CraftId } from './sim/craft';
import type { MapId } from './sim/maps';
import type { Mode } from './sim/run';
import { settings } from './store';

export const plan = {
  event: null as Event | null,
  get map(): MapId { return this.event?.map ?? settings.map; },
  get craft(): CraftId { return this.event?.craft ?? settings.craft; },
  get mode(): Mode | 'event' { return this.event ? 'event' : settings.mode; },
  get wind(): number { return this.event ? this.event.wind ?? 2 : settings.wind; },
  get drain(): number { return this.event ? 1 : settings.drain; },
  /** Lessons in Acro are flown in Acro, whatever you use otherwise. */
  get acro(): boolean { return (this.event?.kind === 'lesson' ? this.event.acro : undefined) ?? settings.acro; },
  get unbreakable(): boolean { return !this.event && settings.unbreakable; },
};
