/**
 * Synthetic stand-in for the technicians' real schedules in the prototype: some appointment slots read as fully booked, so the page shows disabled slots beside the free ones. It is a fixed rule over the
 * cluster, date and slot (the same answer every time), not a business rule - the real availability comes from the scheduling system. Roughly one slot in four is taken, and never the first slot of a day.
 */
export function demoSlotTaken(cluster: string, date: string, slot: string, slotIndex: number): boolean {
  if (slotIndex === 0) return false;
  let h = 0;
  for (const ch of `${cluster}|${date}|${slot}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 4 === 0;
}
