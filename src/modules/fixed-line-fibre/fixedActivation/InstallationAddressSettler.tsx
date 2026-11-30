import { useEffect, useState } from 'react';
import { listEntities } from '../../../services/entityOps';
import { resolveInstallationAddress, type HomeAddressValue, type UimServicePoint } from './installationAddress';

type Values = Record<string, unknown>;

/**
 * Puts the address Check RFS identified on the order, whether or not the Service/Installation Address page is shown: the page is passed over, so this is what writes it (a KID names the whole address, and UIM adds
 * what it holds). Renders nothing.
 */
export function InstallationAddressSettler({ values, setValue }: { values: Values; setValue: (f: string, v: unknown) => void }) {
  const [uim, setUim] = useState<UimServicePoint[] | undefined>();
  useEffect(() => {
    void listEntities<UimServicePoint>('kid-service-points').then(setUim);
  }, []);
  const resolved = values.rfsCheck && uim ? resolveInstallationAddress(values, uim) : undefined;
  const settled = resolved ? JSON.stringify(resolved.address) : undefined;
  const current = JSON.stringify((values.address as HomeAddressValue | undefined) ?? null);
  useEffect(() => {
    if (resolved && settled !== current) setValue('address', resolved.address);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, current]);
  return null;
}
