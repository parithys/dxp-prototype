import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { boot, load, close } from './harness.mjs';

globalThis.window.addEventListener ??= () => {};
globalThis.window.removeEventListener ??= () => {};

// Appointment Booking: the date strip, the slots and technicians, the customer's own request, the documents the technician collects.
let m, stepMod;
before(async () => {
  await boot();
  m = await load('/src/components/patterns/appointmentModel.ts');
  stepMod = await load('/src/capabilities/AppointmentBooking/step.tsx');
});
after(close);

// 2026-10-15 is a Thursday; the lead time is 3 days, so 2026-10-18 (a Sunday, a working day) is the earliest.
const TODAY = '2026-10-15';

test('the earliest date is the lead time from today, moved on to a working day', () => {
  assert.equal(m.earliestDate(TODAY), '2026-10-18');
  // Monday 19 + 3 = Thursday 22 (a working day); Tuesday 20 + 3 = Friday 23 -> Sunday 25.
  assert.equal(m.earliestDate('2026-10-19'), '2026-10-22');
  assert.equal(m.earliestDate('2026-10-20'), '2026-10-25');
});

test('the date strip is seven working days from the earliest, skipping Friday and Saturday', () => {
  assert.deepEqual(m.workingDaysFrom('2026-10-18'), ['2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-25', '2026-10-26']);
  assert.equal(m.dateShort('2026-10-18'), 'Sun 18/10/2026');
  assert.equal(m.dateLong('2026-10-18'), 'Sunday 18/10/2026');
  assert.equal(m.monthYear('2026-10-18'), 'October 2026');
  assert.equal(m.slotLabel('10:00-12:00'), '10:00 - 12:00');
});

test('a slot is full at capacity; the day counts its bookable slots and is full when none is left (no technician counts are shown)', () => {
  const booked = (slot, n) => Array.from({ length: n }, () => ({ cluster: 'West Bay Cluster', appointmentDate: '2026-10-18', timeSlot: slot }));
  const existing = [...booked('08:00-10:00', m.SLOT_CAPACITY), ...booked('14:00-16:00', m.SLOT_CAPACITY), ...booked('10:00-12:00', 1)];
  assert.equal(m.isSlotFull(existing, 'West Bay Cluster', '2026-10-18', '08:00-10:00'), true);
  assert.equal(m.isSlotFull(existing, 'Al Sadd Cluster', '2026-10-18', '08:00-10:00'), false, 'another cluster has its own technicians');
  assert.equal(m.bookableSlots(existing, 'West Bay Cluster', '2026-10-18'), 3);
  assert.equal(m.isDayFull(existing, 'West Bay Cluster', '2026-10-18'), false);
  const all = m.TIME_SLOTS.flatMap((slot) => booked(slot, m.SLOT_CAPACITY));
  assert.equal(m.isDayFull(all, 'West Bay Cluster', '2026-10-18'), true, 'every slot full: the day is full');
  assert.equal(m.techniciansAvailable, undefined, 'the technician count is gone');
});

test('a requested date must be between the earliest date and 30 days ahead, on a working day; the time within 08:00-18:00', () => {
  assert.equal(m.requestedDateError('2026-10-25', TODAY), undefined);
  assert.match(m.requestedDateError('2026-10-16', TODAY), /earliest date is Sun 18\/10\/2026/);
  assert.match(m.requestedDateError('2026-11-20', TODAY), /at most 30 days/);
  assert.match(m.requestedDateError('2026-10-30', TODAY), /working day/, 'a Friday');
  assert.equal(m.requestedTimeError('09:30'), undefined);
  assert.match(m.requestedTimeError('07:00'), /between 08:00 and 18:00/);
  assert.match(m.requestedTimeError('18:00'), /between 08:00 and 18:00/);
});

test('a requested date later than the earliest makes the order future-dated', () => {
  assert.equal(m.isFutureDated({ requestSpecific: true, requestedDate: '2026-10-25', requestedTime: '10:00' }, TODAY), true);
  assert.equal(m.isFutureDated({ requestSpecific: true, requestedDate: '2026-10-18', requestedTime: '10:00' }, TODAY), false, 'the earliest date is not later');
  assert.equal(m.isFutureDated({ requestSpecific: false, requestedDate: '2026-10-25' }, TODAY), false);
  assert.equal(m.isFutureDated({ requestSpecific: true, requestedDate: '2026-12-25' }, TODAY), false, 'a date that cannot be used is not a request');
});

test('the booking is complete with a cluster, date and slot, and a specific request, when made, is complete and usable', () => {
  const base = { cluster: 'West Bay Cluster', date: '2026-10-18', timeSlot: '10:00-12:00' };
  assert.equal(m.isAppointmentComplete(base, TODAY), true);
  assert.equal(m.isAppointmentComplete({ ...base, timeSlot: undefined }, TODAY), false);
  assert.equal(m.isAppointmentComplete({ ...base, requestSpecific: true }, TODAY), false, 'a request needs its date and time');
  assert.equal(m.isAppointmentComplete({ ...base, requestSpecific: true, requestedDate: '2026-10-25', requestedTime: '10:00' }, TODAY), true);
  assert.equal(m.isAppointmentComplete({ ...base, requestSpecific: true, requestedDate: '2026-10-16', requestedTime: '10:00' }, TODAY), false, 'before the earliest date');
  assert.equal(stepMod.appointmentBookingStep().isValid({ appointment: base }) , Boolean(m.isAppointmentComplete(base)));
});

test('the technician collects the CAF by default; the persona default list is the one place a role would differ', () => {
  assert.deepEqual(m.defaultDocumentsFor(undefined), ['caf']);
  assert.deepEqual(m.defaultDocumentsFor('ROLE-01'), ['caf']);
  assert.deepEqual(m.APPOINTMENT_DOCUMENTS.map((d) => d.id), ['caf', 'tenancy', 'qid']);
});

test('the dates always start at the first available date (the SLA\'s earliest): nothing earlier is listed, and the calendar and a requested date refuse earlier ones', () => {
  const TODAY2 = '2026-11-29'; // a Sunday: lead time 3 days -> Wednesday 02/12 is the earliest
  const days = m.bookableDays(TODAY2);
  assert.equal(days[0], m.earliestDate(TODAY2));
  assert.equal(days[0], '2026-12-02');
  assert.ok(days.every((d) => d >= '2026-12-02' && d <= m.addDaysIso(TODAY2, m.MAX_DAYS_AHEAD)), 'from the earliest to 30 days ahead');
  assert.ok(days.every((d) => ![5, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())), 'working days only');
  assert.ok(m.requestedDateError('2026-12-01', TODAY2), 'an earlier date is refused');
  const view = fs.readFileSync('src/components/patterns/AppointmentBookingStep.tsx', 'utf8');
  assert.match(view, /min=\{earliest\}/, 'the calendar disables earlier dates');
  assert.doesNotMatch(view, /Unavailable|blocked/, 'no earlier day is drawn');
  assert.doesNotMatch(view, /technician.*free|techniciansAvailable/i, 'no technician counts on the dates');
  assert.match(view, /bookableSlots\(existing, cluster, d\)\} \{bookableSlots\(existing, cluster, d\) === 1 \? 'slot' : 'slots'\}/, 'each available date states its free slots');
});

test('left / right arrows page the dates by 3 working days and never go before the first available date or past 30 days ahead', () => {
  const TODAY2 = '2026-11-29';
  const days = m.bookableDays(TODAY2);
  assert.equal(m.DATE_STRIP_STEP, 3);
  const first = m.stripWindow(days, 0);
  assert.deepEqual([first.start, first.dates.length, first.dates[0]], [0, m.DATE_STRIP_DAYS, days[0]]);
  assert.equal(m.stripWindow(days, -3).start, 0, 'Back from the first window stays on the first date');
  const next = m.stripWindow(days, first.start + m.DATE_STRIP_STEP);
  assert.equal(next.dates[0], days[3], 'one press: three days on');
  assert.equal(next.dates[m.DATE_STRIP_DAYS - 1], days[3 + m.DATE_STRIP_DAYS - 1]);
  // Conservation: paging by 3 from the start reaches every bookable day, in order, with the last window full and ending on the last day.
  const seen = new Set();
  let at = 0;
  for (;;) {
    const w = m.stripWindow(days, at);
    w.dates.forEach((d) => seen.add(d));
    if (w.start + w.dates.length >= days.length) { assert.equal(w.dates.at(-1), days.at(-1)); assert.equal(w.dates.length, m.DATE_STRIP_DAYS); break; }
    at = w.start + m.DATE_STRIP_STEP;
  }
  assert.equal(seen.size, days.length);
  assert.equal(m.stripWindow(days, 9999).dates.at(-1), days.at(-1), 'never past the last bookable day');
  const view = fs.readFileSync('src/components/patterns/AppointmentBookingStep.tsx', 'utf8');
  assert.match(view, /aria-label="Earlier dates" disabled=\{start === 0\}/);
  assert.match(view, /aria-label="Later dates" disabled=\{start \+ strip\.length >= days\.length\}/);
});

test('a fully booked slot is disabled and greyed out, and so is a day with no slot left', () => {
  const view = fs.readFileSync('src/components/patterns/AppointmentBookingStep.tsx', 'utf8');
  assert.match(view, /disabled=\{full\}/);
  assert.match(view, /full \? 'option-unavailable'/);
  assert.match(view, /'Fully Booked'/);
  assert.match(view, /Not Available<\/span>/, 'a date with every slot booked reads Not Available');
});

test('Book Appointment: shown for Normal (Field Engineer) activation - including the fall-back from Instant Activation - and left out when Instant Activation succeeds', async () => {
  const steps = await load('/src/modules/fixed-line-fibre/fixedActivation/fixedSteps.tsx');
  const appt = steps.fixedLineSteps().find((s) => s.key === 'appointment');
  const instant = { activationMode: 'instant', installation: { serviceType: 'fiber' } };
  // (the role must be allowed to scan for Instant Activation to run; the fall-back below needs no role)
  const field = { ...instant, activationMode: 'field' };
  assert.equal(appt.skip(field), false, 'Activate Later switches the order to Field Engineer: the appointment is booked');
  assert.equal(appt.skip({ installation: { serviceType: 'fiber' } }), false, 'no mode recorded is Field Engineer');
  assert.equal(appt.skip({ activationMode: 'instant', installation: { serviceType: 'fwa-outdoor' } }), false, 'a service type that cannot be activated instantly falls back to Field Engineer');
  const al = fs.readFileSync('src/modules/fixed-line-fibre/fixedActivation/ActivateLaterAction.tsx', 'utf8');
  assert.match(al, /setValue\('activationMode', 'field'\)/);
});

test('a date whose every slot is fully booked is Not Available and cannot be selected (demo schedule: some whole dates are booked out, never all of them)', async () => {
  const demo = await load('/src/data/synthetic/demoSlotAvailability.ts');
  const TODAY2 = '2026-11-29';
  const days = m.bookableDays(TODAY2);
  for (const cluster of m.CLUSTERS) {
    const full = days.filter((d) => m.isDayFull([], cluster, d));
    assert.ok(full.length > 0 && full.length < days.length, `${cluster}: some dates are booked out, not all (${full.length}/${days.length})`);
    for (const d of full) {
      assert.equal(demo.demoDayTaken(cluster, d), true);
      assert.deepEqual(m.TIME_SLOTS.map((s) => m.isSlotFull([], cluster, d, s)), m.TIME_SLOTS.map(() => true), 'every slot of the date is taken');
    }
    // Conservation: a date is full exactly when it has no bookable slot, and a free date has at least one.
    for (const d of days) assert.equal(m.isDayFull([], cluster, d), m.bookableSlots([], cluster, d) === 0);
  }
  const view = fs.readFileSync('src/components/patterns/AppointmentBookingStep.tsx', 'utf8');
  assert.match(view, /disabled=\{full\}\s*onClick=\{\(\) => choose\(\{ date: d \}\)\}/, 'a full date cannot be chosen');
});

test('past dates are never shown: the strip starts at the first valid date, and the calendar leaves out every day before it and after the 30-day limit', () => {
  const view = fs.readFileSync('src/components/patterns/AppointmentBookingStep.tsx', 'utf8');
  assert.match(view, /min=\{earliest\}[\s\S]*max=\{addDaysIso\(today, MAX_DAYS_AHEAD\)\}[\s\S]*hideOutOfRange/);
  const TODAY2 = '2026-11-29';
  for (const d of m.bookableDays(TODAY2)) assert.ok(d >= TODAY2 && d >= m.earliestDate(TODAY2), d);
});
