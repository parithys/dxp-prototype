/**
 * Synthetic stand-in for the technicians' real schedules in the prototype: some appointment slots read as fully booked, so the page shows disabled slots beside the free ones, and some whole dates read as
 * fully booked, so the page shows a date that cannot be chosen. A fixed rule over the cluster, date and slot (the same answer every time), not a business rule - the real availability comes from the
 * scheduling system. Roughly one slot in four is taken, never the first slot of a day (unless the whole date is), and roughly one date in six is taken entirely.
 */
const hashOf = (text: string): number => {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

/** A whole date with every slot booked in the cluster. */
export const demoDayTaken = (cluster: string, date: string): boolean => hashOf(`day|${cluster}|${date}`) % 6 === 0;

export function demoSlotTaken(cluster: string, date: string, slot: string, slotIndex: number): boolean {
  if (demoDayTaken(cluster, date)) return true;
  if (slotIndex === 0) return false;
  return hashOf(`${cluster}|${date}|${slot}`) % 4 === 0;
}
