import { APPOINTMENT_LABEL } from '../../data/stepLabels';
import { AppointmentBooking } from './AppointmentBooking';
import { AppointmentEarliestChip } from '../../components/patterns/AppointmentBookingStep';
import { isAppointmentComplete } from '../../components/patterns/appointmentModel';
import type { AppointmentBookingValue } from '../../components/patterns/appointmentModel';
import { type WizardStep } from 'dxp-ui';

/**
 * Appointment booking, stored under `appointment`; complete once a cluster, date and time slot are chosen and, when the customer asked
 * for a specific date and time, that request is complete and within the allowed dates.
 */
export function appointmentBookingStep(): WizardStep {
  return {
    key: 'appointment',
    label: APPOINTMENT_LABEL,
    // At the right of the title row, level with "Book Appointment".
    headerAction: ({ values, setValue }) => <AppointmentEarliestChip value={values.appointment as AppointmentBookingValue | undefined} onChange={(v) => setValue('appointment', v)} />,
    render: ({ values, setValue }) => (
      <AppointmentBooking value={(values.appointment as AppointmentBookingValue) ?? {}} onChange={(v) => setValue('appointment', v)} />
    ),
    isValid: (values) => isAppointmentComplete(values.appointment as AppointmentBookingValue | undefined),
  };
}
