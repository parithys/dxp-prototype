import { Checkbox, Label } from 'dxp-ui';
import { billingAddressLine, type BillingAddressFields } from '../../engines/billingAddress';

/**
 * A home account's Billing Address, never typed on this page. A new customer's is the Installation Address ("Same as Installation Address" ticked by default, and fixed: there is no other address to show).
 * For a customer with an account on file the box is unticked by default and shows the Billing Address of that account; ticking it shows the Installation Address, unticking it returns to the existing one.
 */
export function HomeBillingAddress({
  installation,
  same,
  existing,
  onChange,
}: {
  installation: BillingAddressFields | undefined;
  /** Whether the box is ticked; undefined is ticked for a new customer, unticked for one with an account on file. */
  same: boolean | undefined;
  /** The Billing Address of the customer's account on file, as one line: shown unless the box is ticked. */
  existing?: string;
  onChange: (next: { same: boolean }) => void;
}) {
  const ticked = existing ? same === true : true;
  return (
    <div className="space-y-3">
      <Label className="flex w-fit choice-label">
        <Checkbox
          checked={ticked}
          // Without an account on file the Installation Address is the only address, so the box is fixed.
          disabled={!existing}
          onCheckedChange={(checked) => onChange({ same: checked === true })}
        />
        Same as Installation Address
      </Label>
      <dl className="text-[length:var(--fs-body)]">
        <div className="spread items-baseline py-1.5 divider-bottom">
          <dt className="text-fg-2">Billing Address</dt>
          <dd className="value-end min-w-0">{ticked ? billingAddressLine(installation) ?? 'No installation address on file yet.' : existing}</dd>
        </div>
      </dl>
    </div>
  );
}
