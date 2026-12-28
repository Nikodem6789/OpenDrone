// Country rules for a camera drone under 250 g, flown for fun in daylight.
// Checked against the linked pages in December 2026. A teaching summary, not legal advice.
import { inZone, zoneDistance, type Zone, type ZoneId } from './zones';

export type Basis = 'law' | 'advice';
export type RegionId = 'us' | 'uk' | 'eu' | 'ca' | 'au' | 'jp';
export interface ZoneRule { ceiling: number; basis: Basis; text: string } // ceiling 0 = no flying at all

export interface Region {
  id: RegionId; name: string; code: string; authority: string; url: string;
  maxHeight: number;
  height: string;
  /** How close you may get to people who are not part of the flight. */
  people: { distance: number; mode: 'horizontal' | 'any'; basis: Basis; text: string } | null;
  /** Minimum distance to buildings, where the law sets one. */
  property: { distance: number; text: string } | null;
  zones: Partial<Record<ZoneId, ZoneRule>>;
  paperwork: string;
}

const no = (text: string, basis: Basis = 'law'): ZoneRule => ({ ceiling: 0, basis, text });
const emergency = no('Stay away from emergency scenes. A drone can ground rescue helicopters.');
const restricted = no('Restricted airspace over a sensitive site. You need permission to enter.');

export const REGIONS: Region[] = [
  {
    id: 'us', name: 'United States', code: 'US', authority: 'FAA', url: 'https://www.faa.gov/uas/recreational_flyers',
    maxHeight: 122, height: 'Fly at or below 400 ft (122 m) in uncontrolled airspace.',
    people: { distance: 5, mode: 'horizontal', basis: 'advice', text: 'Do not fly over people who are not part of your flight.' },
    property: null,
    zones: {
      airfield: no('Controlled airspace. You need FAA authorization (LAANC or DroneZone) before you enter.'),
      event: no('Never fly over a crowd. It endangers people.', 'advice'), restricted, emergency,
      park: no('Drones are banned in US national parks.'),
    },
    paperwork: 'Pass the free TRUST test and carry proof. Registration starts at 250 g.',
  },
  {
    id: 'uk', name: 'United Kingdom', code: 'UK', authority: 'CAA', url: 'https://register-drones.caa.co.uk/drone-code',
    maxHeight: 120, height: 'Stay within 120 m (400 ft) of the closest point of the ground.',
    people: null, property: null,
    zones: {
      airfield: no('Flight Restriction Zone. You need permission from the airfield.'),
      event: no('Never fly over people who are crowded together, whatever your drone weighs.'), restricted, emergency,
    },
    paperwork: 'A Flyer ID is needed from 100 g, and an Operator ID if the drone has a camera.',
  },
  {
    id: 'eu', name: 'European Union', code: 'EU', authority: 'EASA', url: 'https://www.easa.europa.eu/en/domains/drones-air-mobility/operating-drone/open-category-low-risk-civil-drones',
    maxHeight: 120, height: 'Stay below 120 m above the ground.',
    people: null, property: null,
    zones: {
      airfield: no('Drone geographical zone around an airfield. You need permission.'),
      event: no('No flight over assemblies of people.'), restricted, emergency,
    },
    paperwork: 'Register as an operator, because the drone has a camera. Each country also has its own drone zones.',
  },
  {
    id: 'ca', name: 'Canada', code: 'CA', authority: 'Transport Canada', url: 'https://tc.canada.ca/en/aviation/drone-safety/learn-rules-you-fly-your-drone/microdrones',
    maxHeight: 122, height: 'Keep a microdrone below 122 m (400 ft).',
    people: { distance: 10, mode: 'horizontal', basis: 'advice', text: 'Keep a safe horizontal distance from bystanders. The simulator uses 10 m.' },
    property: null,
    zones: {
      airfield: no('Stay far away from aerodromes, airports and heliports.', 'advice'),
      event: no('Any drone at an advertised event needs a special certificate (SFOC).'), restricted, emergency,
      park: no('Drones are not allowed in national parks without a permit.'),
    },
    paperwork: 'No registration or pilot certificate under 250 g, but you must never fly recklessly.',
  },
  {
    id: 'au', name: 'Australia', code: 'AU', authority: 'CASA', url: 'https://www.casa.gov.au/drones/drone-rules/drone-safety-rules',
    maxHeight: 120, height: 'Do not fly higher than 120 m (400 ft) above the ground.',
    people: { distance: 30, mode: 'horizontal', basis: 'law', text: 'Keep at least 30 m from other people, and never fly over them.' },
    property: null,
    zones: {
      airfield: { ceiling: 45, basis: 'law', text: 'Within 5.5 km of a controlled airport, a drone of 250 g or less must stay under 45 m, clear of the airport itself and its flight paths.' },
      event: no('Never fly over people or populous gatherings.'), restricted, emergency,
    },
    paperwork: 'Fly only one drone at a time, by day, and keep it in sight.',
  },
  {
    id: 'jp', name: 'Japan', code: 'JP', authority: 'MLIT', url: 'https://www.mlit.go.jp/en/koku/uas.html',
    maxHeight: 150, height: 'Flying at 150 m or more above the ground needs permission.',
    people: { distance: 30, mode: 'any', basis: 'law', text: 'Keep at least 30 m from people.' },
    property: { distance: 30, text: 'Keep at least 30 m from buildings and other property.' },
    zones: {
      airfield: no('Airspace around airports needs permission.'),
      town: no('Densely Inhabited District. Flying here needs permission.'),
      event: no('Flying over an event site needs approval.'), restricted, emergency,
    },
    paperwork: 'Drones of 100 g or more must be registered, show their ID and broadcast Remote ID.',
  },
];
export const region = (id: RegionId) => REGIONS.find((r) => r.id === id)!;

/** The law says "in sight" and gives no number. The simulator treats this as the limit for a drone this small. */
export const SIGHT_RANGE = 400;
/** The runway itself is always off limits, even where a height cap applies around it. It and the ground beside it start this far inside the airfield zone. */
export const AIRFIELD_CORE = 26;
/** Every country says to give way to crewed aircraft, without a number. The simulator counts this as too close. */
export const AIRCRAFT_GAP = 130;

export interface Violation { id: string; title: string; text: string; basis: Basis }
export interface FlightContext {
  x: number; z: number; agl: number;
  pilotDistance: number; sightBlocked: boolean;
  personHorizontal: number; personAny: number; propertyDistance: number;
  zones: Zone[];
  /** Metres to the closest plane in the air. */
  aircraft?: number;
}

export function evaluate(r: Region, c: FlightContext): Violation[] {
  const out: Violation[] = [];
  if ((c.aircraft ?? Infinity) < AIRCRAFT_GAP) out.push({ id: 'aircraft', title: 'Too close to an aircraft', text: 'Crewed aircraft always have priority. Go down at once and move away from their path.', basis: 'law' });
  for (const q of c.zones) {
    const rule = r.zones[q.id];
    if (!rule || !inZone(q, c.x, c.z)) continue;
    const core = q.id === 'airfield' && inZone(q, c.x, c.z, -AIRFIELD_CORE);
    if (rule.ceiling === 0 || core || c.agl > rule.ceiling)
      out.push({ id: q.id, title: rule.ceiling && !core ? `${q.name}: stay under ${rule.ceiling} m` : `No-fly zone: ${q.name}`, text: rule.text, basis: rule.basis });
  }
  if (c.agl > r.maxHeight + 1.5) out.push({ id: 'height', title: `Too high: limit is ${r.maxHeight} m`, text: r.height, basis: 'law' });
  if (c.pilotDistance > SIGHT_RANGE || c.sightBlocked)
    out.push({
      id: 'sight', title: c.sightBlocked ? 'Drone hidden from view' : 'Drone too far away to see',
      text: 'You must be able to see your drone directly at all times.', basis: 'law',
    });
  if (r.people) {
    const d = r.people.mode === 'any' ? c.personAny : c.personHorizontal;
    if (d < r.people.distance) out.push({ id: 'people', title: 'Too close to people', text: r.people.text, basis: r.people.basis });
  }
  if (r.property && c.propertyDistance < r.property.distance)
    out.push({ id: 'property', title: 'Too close to buildings', text: r.property.text, basis: 'law' });
  return out;
}

/** Zones coming up, so the pilot is told before entering. */
export function approaching(r: Region, zones: Zone[], x: number, z: number, within = 45) {
  return zones.filter((q) => { const d = zoneDistance(q, x, z); return r.zones[q.id] && d > 0 && d < within; });
}
