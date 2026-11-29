/**
 * New Home Connection's IPTV add-on: the agent enables IPTV, picks a bundle plan, and - when the bundle carries a set-top box (STB) - chooses Premium, Lite or none (the box
 * may be free or chargeable depending on the bundle); once a Premium or Lite STB is chosen the agent is asked about additional physical STBs, which are always chargeable. The terms are stated on the bundle's
 * add-ons/discounts record (`stb`, `extraStbPriceQAR`); nothing here is inferred from a name. STB charges are one-time, paid at activation; the bundle itself is monthly.
 */
export type StbChoice = 'premium' | 'lite' | 'none';
export const MAX_EXTRA_STBS = 5;

export interface IptvStbTerms {
  /** The bundle comes with an STB the agent may take. */
  included: boolean;
  litePriceQAR: number;
  premiumPriceQAR: number;
}
export interface IptvBundleTerms {
  stb?: IptvStbTerms;
  /** Price of each additional physical STB (always chargeable). */
  extraStbPriceQAR?: number;
}
export interface HomeIptvSelection {
  enabled: boolean;
  /** The plan itself includes IPTV (Triple Play): IPTV is on without the agent enabling it, and a bundle is optional. */
  planIncluded?: boolean;
  bundleId?: string;
  /** Whether the chosen bundle offers an STB, copied when it was chosen. */
  stbOffered?: boolean;
  stb?: StbChoice;
  /** The serial number of the Premium or Lite box, captured by scanning its barcode; cleared when the box choice changes or the agent removes it. */
  stbSerial?: string;
  /** Additional physical STBs: undefined until the agent answers, 0 for none. */
  extraStbs?: number;
  /** The serial number of each additional box, in order (index 0 is the first additional STB), captured by scanning; only the first `extraStbs` are read. */
  extraStbSerials?: string[];
}

export const stbLabel = (c: StbChoice) => (c === 'premium' ? 'Premium STB' : c === 'lite' ? 'Lite STB' : 'App Only');

/** What the STB that comes with the bundle costs for the choice made (free for a free box, nothing for no box). */
export function includedStbChargeQar(bundle: IptvBundleTerms | undefined, sel: HomeIptvSelection | undefined): number {
  if (!bundle?.stb?.included || !sel?.stb || sel.stb === 'none') return 0;
  return sel.stb === 'premium' ? bundle.stb.premiumPriceQAR : bundle.stb.litePriceQAR;
}
/** Whether the customer is asked about additional boxes: only once a Premium or Lite STB is chosen (no STB, no question). */
export const asksAdditionalStbs = (sel: HomeIptvSelection | undefined): boolean => sel?.stb === 'premium' || sel?.stb === 'lite';
export const extraStbCount = (sel: HomeIptvSelection | undefined): number => (asksAdditionalStbs(sel) ? Math.min(MAX_EXTRA_STBS, Math.max(0, Math.floor(sel?.extraStbs ?? 0))) : 0);
export const extraStbChargeQar = (bundle: IptvBundleTerms | undefined, sel: HomeIptvSelection | undefined): number => extraStbCount(sel) * (bundle?.extraStbPriceQAR ?? 0);

/** The one-time charges the IPTV choice adds to the order, each a line (a free STB adds none). */
export function iptvOneTimeLines(bundle: IptvBundleTerms | undefined, sel: HomeIptvSelection | undefined): { key: string; label: string; amountQAR: number }[] {
  if (!sel?.enabled || !bundle) return [];
  const lines: { key: string; label: string; amountQAR: number }[] = [];
  const included = includedStbChargeQar(bundle, sel);
  if (included > 0 && sel.stb && sel.stb !== 'none') lines.push({ key: 'iptv-stb', label: `IPTV ${stbLabel(sel.stb)}`, amountQAR: included });
  const extra = extraStbChargeQar(bundle, sel);
  if (extra > 0) lines.push({ key: 'iptv-extra-stb', label: `IPTV Additional ${sel.stb === 'lite' ? 'Lite' : 'Premium'} STB x ${extraStbCount(sel)}`, amountQAR: extra });
  return lines;
}

/** `serials`: the boxes' serial numbers are captured on the Add-ons page (an Instant Activation order scans them in the journey; a Field Engineer order leaves them to the field engineer). Disabled needs nothing, and neither does an enabled switch with no bundle chosen; a chosen bundle needs the STB choice when the bundle offers one, the serial number of a Premium or Lite STB, and - after one - an answer on additional STBs, with a serial number for each additional box. */
export function isIptvComplete(sel: HomeIptvSelection | undefined, serials = true): boolean {
  if (!sel?.enabled) return true;
  // IPTV is optional: with no bundle chosen nothing has been added, so the page is complete and Continue is never held for it.
  if (!sel.bundleId) return true;
  if (sel.stbOffered && !sel.stb) return false;
  // A Premium or Lite box is a physical unit: its serial number has to be scanned (or entered) before the choice is complete.
  if (serials && asksAdditionalStbs(sel) && !sel.stbSerial?.trim()) return false;
  // Additional boxes are no longer asked on the Add-ons page: none requested (extraStbs undefined) is a complete answer.
  if (!asksAdditionalStbs(sel)) return true;
  // Each additional box needs its own serial number, as the first box does.
  return !serials || Array.from({ length: extraStbCount(sel) }).every((_, i) => Boolean(sel.extraStbSerials?.[i]?.trim()));
}
