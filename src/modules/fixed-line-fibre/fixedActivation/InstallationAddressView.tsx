import { useEffect, useState } from 'react';
import { COUNTRY_DIAL_CODES, Input, Select } from 'dxp-ui';
import { listEntities } from '../../../services/entityOps';
import { useAreaOptions } from '../../../hooks/useAreaOptions';
import { resolveInstallationAddress, statedAddressFields, type HomeAddressValue, type UimServicePoint } from './installationAddress';

type Values = Record<string, unknown>;

/**
 * Service/Installation Address (see installationAddress.ts): the address Check RFS identified. What RFS (and UIM) state is read-only - the Kahramaa Meter ID and Vodafone Premise ID always, the Zone, Street,
 * Building and Area, and any other field they filled; a field they left empty (the Unit, Floor, PO Number, City, Country) is the agent's to fill in. The description of the address is given on Check RFS.
 * Continue passes the page over: it is opened from the journey summary, to view or complete the address.
 */
export function InstallationAddressView({ values, setValue }: { values: Values; setValue: (f: string, v: unknown) => void }) {
  const [uim, setUim] = useState<UimServicePoint[]>([]);
  const [loaded, setLoaded] = useState(false);
  const cities = useAreaOptions();
  useEffect(() => {
    void listEntities<UimServicePoint>('kid-service-points').then((rows) => {
      setUim(rows);
      setLoaded(true);
    });
  }, []);
  const a = resolveInstallationAddress(values, uim).address;
  const stated = statedAddressFields(values, uim);
  // The order carries the address the page shows, once the sources have been read.
  const shown = JSON.stringify(a);
  const current = JSON.stringify((values.address as HomeAddressValue | undefined) ?? null);
  useEffect(() => {
    if (loaded && shown !== current) setValue('address', a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, shown]);
  const edit = (patch: Partial<HomeAddressValue>) => setValue('address', { ...a, ...patch });
  const locked = (f: keyof HomeAddressValue) => stated.has(f);
  return (
    <div className="space-y-6">
      <section aria-label="Installation Address" className="space-y-6">
        {/* The service identifiers first, then a rule, then the address: the order of the address form every journey uses. The identifiers are the KID the RFS check selected: never typed. */}
        <div className="pair-grid">
          <Input label="Kahramaa Meter ID" readOnly value={a.kidLocationId ?? ''} />
          <Input label="Vodafone Premise ID" readOnly value={a.vodafoneId ?? ''} />
        </div>
        <div role="separator" className="divider-top" />
        <div className="grid-3-end">
          <Input label="Zone Number" required readOnly value={a.zone ?? ''} />
          <Input label="Street Number" required readOnly value={a.streetNo ?? ''} />
          <Input label="Building Number" required readOnly value={a.buildingNo ?? ''} />
          <Input label="Unit Number / Apartment Number / Flat Number" readOnly={locked('aptFlatUnit')} placeholder={locked('aptFlatUnit') ? undefined : 'e.g. 4B, 1402'} value={a.aptFlatUnit ?? ''} onChange={(e) => edit({ aptFlatUnit: e.target.value })} />
          <Input label="Floor" readOnly={locked('floor')} placeholder={locked('floor') ? undefined : 'e.g. 4'} value={a.floor ?? ''} onChange={(e) => edit({ floor: e.target.value })} />
          <Input label="PO Number" readOnly={locked('poBox')} inputMode="numeric" placeholder={locked('poBox') ? undefined : 'e.g. 24501'} value={a.poBox ?? ''} onChange={(e) => edit({ poBox: e.target.value })} />
          {locked('city') ? (
            <Input label="City" readOnly value={a.city ?? ''} />
          ) : (
            <Select label="City" placeholder="Select a city" searchable options={[...new Set([...(a.city ? [a.city] : []), ...cities])].map((c) => ({ value: c, label: c }))} value={a.city ?? ''} onChange={(e) => edit({ city: e.target.value })} />
          )}
          {locked('country') ? (
            <Input label="Country" readOnly value={a.country ?? ''} />
          ) : (
            <Select label="Country" placeholder="Select a country" searchable options={[...new Set([...(a.country ? [a.country] : []), ...COUNTRY_DIAL_CODES.map((c) => c.name)])].map((c) => ({ value: c, label: c }))} value={a.country ?? ''} onChange={(e) => edit({ country: e.target.value })} />
          )}
          {/* The Area follows from the Zone, Street and Building: derived, never typed. */}
          <Input label="Area" readOnly value={a.area ?? ''} />
        </div>
      </section>
    </div>
  );
}
