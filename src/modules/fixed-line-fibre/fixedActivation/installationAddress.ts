import { AVAILABILITY_BUILDINGS, type AvailabilityBuilding, type AvailabilityUnit } from '../../../data/reference/serviceAvailabilityData';
import type { ZsbAddressValue } from '../../../components/patterns/ZsbAddressStep';

/**
 * New Home Connection's Installation Address (after Number Selection for Fibre, after SIM Selection for FWA). The order comes from Check RFS, so the address is never typed here:
 *  - the selected KID names a unit in the RFS data (and, where UIM holds the KID, its service point), and the whole address is populated from them;
 *  - with no KID (the agent searched a building and chose no unit) it is the Zone, Street and Building the RFS check gave, with the Area derived from them.
 * Either way it is read-only, and the Address Description the agent gave on Check RFS goes with it.
 */
export type HomeAddressValue = ZsbAddressValue & { city?: string; buildingName?: string };

/** A service point UIM holds for a KID (kid-service-points). */
export interface UimServicePoint {
  id: string;
  vfid?: string;
  zone?: string;
  street?: string;
  building?: string;
  city?: string;
  poBox?: string;
  country?: string;
  area?: string;
  addressLine?: string;
}

export type InstallationAddressSource =
  | { mode: 'populated'; source: 'RFS' | 'UIM'; kid: string; address: HomeAddressValue }
  | { mode: 'manual'; address: HomeAddressValue };

type Zsb = { zone?: string; streetNo?: string; buildingNo?: string };

/** The RFS building at a zone / street / building. */
export const buildingAt = (a: Zsb | undefined, buildings: readonly AvailabilityBuilding[] = AVAILABILITY_BUILDINGS): AvailabilityBuilding | undefined =>
  a?.zone && a.streetNo && a.buildingNo ? buildings.find((b) => b.zone === a.zone && b.street === a.streetNo && b.building === a.buildingNo) : undefined;

/** The Area the Zone, Street and Building determine (the RFS building's area); undefined when no building matches - never guessed. */
export const deriveArea = (a: Zsb | undefined, buildings: readonly AvailabilityBuilding[] = AVAILABILITY_BUILDINGS): string | undefined => buildingAt(a, buildings)?.area;

/** An object without its undefined or blank values: what a source states, so a source that states nothing never overwrites what was given. */
const definedOnly = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')) as T;

/** The RFS building and unit a KID names. */
export function unitOfKid(kid: string | undefined, buildings: readonly AvailabilityBuilding[] = AVAILABILITY_BUILDINGS): { building: AvailabilityBuilding; unit: AvailabilityUnit } | undefined {
  if (!kid) return undefined;
  for (const building of buildings) {
    const unit = building.units.find((u) => u.kid === kid);
    if (unit) return { building, unit };
  }
  return undefined;
}

/**
 * Where the address comes from. With a KID the RFS data names the unit, so the whole address is populated (and UIM adds what it holds - PO Number, City, Country - when it has the KID);
 * without one the address is captured manually from the Zone / Street / Building the RFS check gave.
 */
export function resolveInstallationAddress(values: Record<string, unknown>, uim: readonly UimServicePoint[] = [], buildings: readonly AvailabilityBuilding[] = AVAILABILITY_BUILDINGS): InstallationAddressSource {
  const kid = (values.rfsCheck as { kid?: string } | undefined)?.kid;
  const found = unitOfKid(kid, buildings);
  if (kid && found) {
    const { building, unit } = found;
    const point = uim.find((p) => p.id === kid && (!p.vfid || p.vfid === unit.vfid)) ?? uim.find((p) => p.id === kid);
    const given = (values.address as HomeAddressValue | undefined) ?? {};
    // What RFS and UIM state is the address's own and wins; what they leave out stays what the agent gave (the page lets them fill it in).
    const stated = definedOnly<HomeAddressValue>({
      zone: building.zone,
      streetNo: building.street,
      buildingNo: building.building,
      aptFlatUnit: unit.unit,
      floor: unit.floor,
      area: building.area,
      buildingName: building.name,
      kidLocationId: unit.kid,
      vodafoneId: unit.vfid,
      city: point?.city,
      poBox: point?.poBox,
      country: point?.country,
    });
    // The Address Description the agent gave on Check RFS wins over the one UIM holds.
    const address: HomeAddressValue = { ...given, ...stated, ...(given.addressLine?.trim() ? {} : point?.addressLine ? { addressLine: point.addressLine } : {}) };
    return { mode: 'populated', source: point ? 'UIM' : 'RFS', kid: kid, address };
  }
  const given = (values.address as HomeAddressValue | undefined) ?? {};
  return { mode: 'manual', address: { ...given, area: deriveArea(given, buildings) ?? given.area } };
}

/** Nothing is asked here: the address is the one Check RFS identified (Zone, Street and Building, and the unit when a KID named one; the Unit is optional on Check RFS). */
export function isInstallationAddressValid(values: Record<string, unknown>): boolean {
  const a = resolveInstallationAddress(values).address;
  return Boolean(a.zone && a.streetNo && a.buildingNo);
}

/**
 * The address Check RFS identified is the confirmed Service/Installation Address, with or without a KID (a KID adds its unit and what UIM holds): it is put on the order and never asked again, so Continue
 * passes the page over. The page stays in the rail and Back or a rail click opens it to view the address, read-only.
 */
export const installationAddressConfirmed = (values: Record<string, unknown>): boolean => Boolean(values.rfsCheck);

/** The address fields RFS (or UIM) states for this order, so the page keeps them read-only; every other field is the agent's to fill in. Zone, Street, Building and Area are always the check's. */
export function statedAddressFields(values: Record<string, unknown>, uim: readonly UimServicePoint[] = []): ReadonlySet<keyof HomeAddressValue> {
  const resolved = resolveInstallationAddress(values, uim);
  const base: (keyof HomeAddressValue)[] = ['zone', 'streetNo', 'buildingNo', 'area', 'kidLocationId', 'vodafoneId'];
  if (resolved.mode !== 'populated') return new Set(base);
  const stated = ['aptFlatUnit', 'floor', 'city', 'poBox', 'country'] as const;
  const kid = (values.rfsCheck as { kid?: string } | undefined)?.kid;
  const unit = unitOfKid(kid)?.unit;
  const point = uim.find((p) => p.id === kid);
  const fromSource: Record<(typeof stated)[number], unknown> = { aptFlatUnit: unit?.unit, floor: unit?.floor, city: point?.city, poBox: point?.poBox, country: point?.country };
  return new Set([...base, ...stated.filter((f) => fromSource[f])]);
}
