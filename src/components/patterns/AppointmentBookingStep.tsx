import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, CALENDAR_ICON, CHEVRON_LEFT, CHEVRON_RIGHT, Checkbox, Icon, DateInput, Textarea, CLOCK, Label } from 'dxp-ui';
import { isWorkingDay } from '../../data/portInRules';
import { CARD_IDLE, CARD_SELECTED, SelectedTick } from '../primitives/offerCardParts';
import {
  APPOINTMENT_DOCUMENTS,
  CLUSTERS,
  LEAD_TIME_DAYS,
  MAX_DAYS_AHEAD,
  TIME_SLOTS,
  addDaysIso,
  DATE_STRIP_STEP,
  bookableSlots,
  bookableDays,
  stripWindow,
  isDayFull,
  dateLong,
  dateShort,
  dayOfMonth,
  defaultDocumentsFor,
  earliestDate,
  isSlotFull,
  monthYear,
  slotLabel,
  todayIso,
  weekdayShort,
} from './appointmentModel';
import type { AppointmentBookingValue, BookedAppointment } from './appointmentModel';
import { useAppSelector } from '../../stores/hooks';
import { listEntities } from '../../services/entityOps';

export type { AppointmentBookingValue } from './appointmentModel';

interface AppointmentBookingStepProps {
  value: AppointmentBookingValue;
  onChange: (value: AppointmentBookingValue) => void;
}

// Pattern 9: Appointment Booking - the SLA cluster, then the date strip (the working days from the earliest date the SLA allows, paged with arrows), the selected day's time slots (a full one disabled), the customer's own request for a specific date and time
// (a later date makes the order future-dated), the appointment notes and the documents the technician collects (defaulted from
// the persona). Bounded by the location's SLA cluster (SCR-028/049/083/109/115). Book Appointment fields (FLD-372-377): Collect
// QID/CAF are the document choices here; the FNP Identifier is handled by the caller.
/**
 * The earliest bookable date and the lead time, as the chip at the right of the Book Appointment title row (the step's `headerAction`). Choosing it starts the booking from the earliest available date:
 * the date strip goes back to it and that date is selected (a slot chosen for another date is dropped).
 */
export function AppointmentEarliestChip({ value, onChange }: { value: AppointmentBookingValue | undefined; onChange: (next: AppointmentBookingValue) => void }) {
  const earliest = earliestDate(todayIso());
  return (
    <button type="button" className="chip-soft chip-action" aria-label={`Start from the earliest available date, ${dateShort(earliest)}`} onClick={() => onChange({ ...(value ?? {}), date: earliest, timeSlot: undefined })}>
      <Icon path={CLOCK} className="size-4 " />
      Earliest: {dateShort(earliest)} (Lead time: {LEAD_TIME_DAYS} days)
    </button>
  );
}

export function AppointmentBookingStep({ value, onChange }: AppointmentBookingStepProps) {
  const [existing, setExisting] = useState<BookedAppointment[]>([]);
  const personaId = useAppSelector((s) => s.persona.activePersonaId);
  const today = todayIso();
  const earliest = earliestDate(today);
  // The strip always starts at the first available date (the SLA's earliest): the arrows move it by DATE_STRIP_STEP working days through the bookable days, never before that first date; a date picked on the
  // calendar (up to MAX_DAYS_AHEAD days ahead) moves the window to it.
  const days = useMemo(() => bookableDays(today), [today]);
  const [offset, setOffset] = useState(0);
  const { start, dates: strip } = useMemo(() => stripWindow(days, offset), [days, offset]);
  const calendarRef = useRef<HTMLDivElement>(null);
  // The date being the earliest (the Earliest chip, or the agent picking it) brings the strip back to the start.
  useEffect(() => {
    if (value.date === earliest) setOffset(0);
  }, [value.date, earliest]);

  useEffect(() => {
    listEntities<BookedAppointment>('appointments').then(setExisting);
    // Starts on the earliest date with the persona's documents; a date outside the strip or a slot this step no longer offers is dropped.
    const dateOk = value.date !== undefined && days.includes(value.date);
    const slotOk = dateOk && value.timeSlot !== undefined && TIME_SLOTS.includes(value.timeSlot);
    const patch: AppointmentBookingValue = {};
    // No cluster is asked: the booking is made in the first SLA cluster (the cluster follows the location in the real system - not in this data).
    if (!value.cluster) patch.cluster = CLUSTERS[0];
    if (!dateOk) patch.date = earliest;
    if (!slotOk && value.timeSlot !== undefined) patch.timeSlot = undefined;
    if (value.documents === undefined) patch.documents = defaultDocumentsFor(personaId);
    if (Object.keys(patch).length > 0) onChange({ ...value, ...patch });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { cluster, date, timeSlot } = value;
  // The date the booking opens on is the earliest one that still has a slot: a fully booked day is not offered as the start.
  useEffect(() => {
    if (!cluster || !date || existing.length === 0 || value.timeSlot || !isDayFull(existing, cluster, date)) return;
    const next = strip.find((d) => !isDayFull(existing, cluster, d));
    if (next && next !== date) onChange({ ...value, date: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing, cluster, date]);
  const slotFull = (c: string | undefined, d: string | undefined, s: string) => Boolean(c && d && isSlotFull(existing, c, d, s));
  // A cluster or date change keeps the chosen slot only while it is still free there.
  const choose = (patch: Partial<AppointmentBookingValue>) => {
    const next = { ...value, ...patch };
    onChange(next.timeSlot && slotFull(next.cluster, next.date, next.timeSlot) ? { ...next, timeSlot: undefined } : next);
  };

  const documents = value.documents ?? defaultDocumentsFor(personaId);
  const defaults = defaultDocumentsFor(personaId);
  const toggleDocument = (id: string, on: boolean) => onChange({ ...value, documents: on ? [...documents, id] : documents.filter((d) => d !== id) });


  return (
    <div className="space-y-6">
      <section aria-label="Appointment date" className="space-y-3">
        <div className="split gap-2">
          <h3 className="title title-lg">Select appointment date - {monthYear(date ?? earliest)}</h3>
          {/* A calendar button: it opens the same calendar as a date field's, to pick a date beyond the strip. */}
          <div className="relative date-picker-proxy" ref={calendarRef}>
            <Button
              variant="secondary"
              size="icon"
              type="button"
              aria-label="Choose a date from the calendar"
              className="btn-icon-bordered text-fg size-9"
              onClick={() => calendarRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Choose date"]')?.click()}
            >
              <Icon path={CALENDAR_ICON} className="size-5" />
            </Button>
            <div className="date-picker-proxy-field">
            <DateInput
              aria-hidden="true"
              tabIndex={-1}
              format="iso"
              min={earliest}
              max={addDaysIso(today, MAX_DAYS_AHEAD)}
              isDateDisabled={(d) => !isWorkingDay(d)}
              hideOutOfRange
              value={date ?? ''}
              onChange={(e) => {
                const picked = e.target.value;
                if (!picked || !isWorkingDay(picked)) return;
                const at = days.indexOf(picked);
                if (at >= 0) setOffset(at);
                choose({ date: picked });
              }}
            />
            </div>
          </div>
        </div>
        <div className="date-strip">
        <Button variant="secondary" size="icon" type="button" aria-label="Earlier dates" disabled={start === 0} onClick={() => setOffset(Math.max(0, start - DATE_STRIP_STEP))} className="btn-icon-bordered date-strip-arrow">
          <Icon path={CHEVRON_LEFT} className="size-5" />
        </Button>
        <div className="calendar-grid flex-1 min-w-0">
          {strip.map((d) => {
            const selected = date === d;
            const full = Boolean(cluster && isDayFull(existing, cluster, d));
            return (
              <button
                key={d}
                type="button"
                aria-pressed={selected}
                disabled={full}
                onClick={() => choose({ date: d })}
                className={`option-cell disabled:cursor-not-allowed ${full ? 'option-unavailable' : selected ? CARD_SELECTED : CARD_IDLE}`}
              >
                {selected && !full && <SelectedTick />}
                <span className={`block ${full ? 'text-muted' : 'text-secondary'}`}>{weekdayShort(d)}</span>
                <span className={`block title title-xl ${full ? 'text-muted' : ''}`}>{dayOfMonth(d)}</span>
                {/* What the date still has: the number of free slots (never a technician count); a date with none reads Not Available. */}
                {full ? <span className="block caption-muted">Not Available</span> : cluster && <span className="block caption-muted">{bookableSlots(existing, cluster, d)} {bookableSlots(existing, cluster, d) === 1 ? 'slot' : 'slots'}</span>}
              </button>
            );
          })}
        </div>
        <Button variant="secondary" size="icon" type="button" aria-label="Later dates" disabled={start + strip.length >= days.length} onClick={() => setOffset(start + DATE_STRIP_STEP)} className="btn-icon-bordered date-strip-arrow">
          <Icon path={CHEVRON_RIGHT} className="size-5" />
        </Button>
        </div>
      </section>

      <section aria-label="Available slots" className="space-y-3">
        <div className="split gap-2">
          <h3 className="title title-lg">Available slots - {dateLong(date ?? earliest)}</h3>
        </div>
        {cluster ? (
          <div className="pair-grid-sm sm:grid-cols-5">
            {TIME_SLOTS.map((slot) => {
              const full = slotFull(cluster, date, slot);
              const selected = timeSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  aria-pressed={selected}
                  disabled={full}
                  onClick={() => choose({ timeSlot: slot })}
                  className={`option-cell disabled:cursor-not-allowed ${
                    full ? 'option-unavailable' : selected ? CARD_SELECTED : CARD_IDLE
                  }`}
                >
                  {selected && !full && <SelectedTick />}
                  <span className={`title title-md block ${full ? 'text-muted' : ''}`}>{slotLabel(slot)}</span>
                  <span className={`block text-[length:var(--fs-body)] ${full ? 'text-muted' : 'text-fg-2'}`}>{full ? 'Fully Booked' : selected ? 'Selected' : 'Available'}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="muted-body">Choose an SLA cluster to see its slots.</p>
        )}
      </section>


      <Textarea
        label="Appointment Notes"
        placeholder="Customer available after 10:00. Gate code 4471. Call before arrival."
        value={value.comments ?? ''}
        onChange={(e) => onChange({ ...value, comments: e.target.value })}
      />

      <section aria-label="Documents the technician collects" className="space-y-2">
        <div className="wrap-loose gap-2 items-baseline justify-between">
          <h3 className="title title-lg">Documents the Technician Collects</h3>
        </div>
        <ul className="card card-inherit-fill divide-y divide-border-soft">
          {APPOINTMENT_DOCUMENTS.map((doc) => {
            const checked = documents.includes(doc.id);
            return (
              <li key={doc.id}>
                <Label className="row pad-row body-text cursor-pointer">
                  <Checkbox checked={checked} onCheckedChange={(checked) => toggleDocument(doc.id, (checked === true))} />
                  <span className="flex-1">{doc.label}</span>
                  <Badge>{checked ? (defaults.includes(doc.id) ? 'Default' : 'Added') : 'Not required'}</Badge>
                </Label>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
