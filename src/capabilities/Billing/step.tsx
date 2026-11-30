import type { GuidedContactValue } from '../../components/patterns/guidedContactModel';
import { accountTypeForJourney } from '../../engines/creditLimit';
import { CreditLimitCard } from '../../components/patterns/CreditLimitCard';
import { billingSummary } from './summary';
import { displayedEmail, displayedMobile, primaryContactMobile } from '../../components/patterns/guidedContactModel';
import type { EligibilityResult } from '../../components/domain/eligibilityTypes';
import type { ZsbAddressValue } from '../../components/patterns/ZsbAddressStep';
import { Billing } from './Billing';
import { toLocalMsisdn } from '../../components/domain/msisdnPickerModel';
import { BillingAccountAutoResolver } from '../../components/patterns/BillingAccountAutoResolver';
import { BILLING_PROFILE_LABEL } from '../../data/stepLabels';
import { requirementForCondition } from '../../engines/journeyDocuments';
import type { AdditionalDocument } from '../DocumentUpload';
import { isBillingAccountValid } from '../../components/patterns/billingAccountModel';
import type { BillingAccountValue } from '../../components/patterns/billingAccountModel';
import { type WizardStep } from 'dxp-ui';

// "Billing Profile" (2026-09-28 request) - Step 3, immediately
// after Communication Address. NOT a revival of the old Billing
// step removed 2026-09-25 (Language/Payment Type/Payment Method/
// Bill Media, SCR-156) - that component is gone. This
// is a different, much larger step: pick one of the customer's
// existing billing accounts, or create one (contact, address,
// card-on-file tokenization, bill cycle, and the profile's own
// name/media/schedule) - see BillingAccountStep.tsx's own notes on
// which parts of this are evidenced business rule versus an
// app-level demo assumption (the "Gatan" gateway name and the
// "VIP" segment/7th-of-month default have no evidence anywhere in
// this corpus).
type BillingJourney = 'postpaid' | 'fixed-line';
export function billingStep(
  opts: {
    /** What the new profile is for, in its name ("... - Postpaid"). */
    profileSuffix?: string;
    /** The journey the agent started, which decides the account type (default postpaid); a function when one wizard serves several products. */
    journey?: BillingJourney | ((values: Record<string, unknown>) => BillingJourney);
    /**
     * New Home Connection: a new account's Billing Address is "Same as Installation Address" unless the agent - a persona that may edit it - gives another, and an existing account's address is edited
     * only by such a persona. The page is passed over like every other journey's (the resolver picks or creates the account); it stays in the rail, and going back opens it. Off: the page is what it always was.
     */
    homeBillingAddress?: boolean;
  } = {}
): WizardStep {
  return {
    key: 'billingAccount',
    summary: billingSummary,
    // Passed over on the way forward, always: an existing billing account is selected automatically, or one is created when there is none (never
    // reported as a problem): BillingAccountAutoResolver, mounted by the wizard for this step wherever the journey enters it (a journey that skips
    // Product Selection included). A new account takes the default credit limit for the segment (the agent's choice, if any, still wins). The step
    // stays in the rail, so the agent can go back to change the profile or choose a different credit limit.
    autoPass: () => true,
    headless: ({ values, setValue }) => {
      const contact = values.contact as GuidedContactValue | undefined;
      if (!contact?.moiResult) return null;
      return (
        <BillingAccountAutoResolver
          customerId={(values.eligibility as EligibilityResult | undefined)?.customerId}
          customerName={contact.moiResult.name}
          profileSuffix={opts.profileSuffix}
          accountType={accountTypeForJourney(typeof opts.journey === 'function' ? opts.journey(values) : (opts.journey ?? 'postpaid'))}
          value={(values.billingAccount as BillingAccountValue) ?? {}}
          onChange={(v) => setValue('billingAccount', v)}
        />
      );
    },
    label: BILLING_PROFILE_LABEL,
    render: ({ values, setValue }) => {
      const eligibility = values.eligibility as EligibilityResult | undefined;
      const address = values.address as ZsbAddressValue | undefined;
      // A prefilled address (taken from the billing profile, or placeholders) is not a typed one: its line is used whole, and a placeholder is no address.
      const prefilled = Boolean((address as { prefilledKey?: string } | undefined)?.prefilledKey);
      const defaultAddressLine = prefilled
        ? address?.addressLine && address.addressLine !== '-' ? address.addressLine : undefined
        : [address?.streetNo && `Street ${address.streetNo}`, address?.zone && `Zone ${address.zone}`, address?.area, address?.addressLine]
            .filter(Boolean)
            .join(', ') || undefined;
      const billing = (values.billingAccount as BillingAccountValue) ?? {};
      // The VAT supporting document is kept with the CAF's additional documents, under the requirement it satisfies: Additional Documents then shows it as attached.
      const vatRequirement = requirementForCondition('vat-registration');
      const caf = (values.caf as { additionalDocuments?: AdditionalDocument[] } | undefined) ?? {};
      const attachedDocs = caf.additionalDocuments ?? [];
      const setVatDocument = (d: AdditionalDocument | undefined) =>
        vatRequirement && setValue('caf', { ...caf, additionalDocuments: [...attachedDocs.filter((x) => x.requirementId !== vatRequirement.id), ...(d ? [d] : [])] });
      const nationality = eligibility?.nationality ?? (values.contact as GuidedContactValue | undefined)?.moiResult?.nationality;
      return (
        <>
        <Billing
          customerId={eligibility?.customerId}
          defaultAddressLine={defaultAddressLine}
          value={(values.billingAccount as BillingAccountValue) ?? {}}
          onChange={(v) => {
            setValue('billingAccount', v);
            // A VAT number taken out again takes its document with it, and so does leaving the new account for an existing profile: VAT is a new-account detail.
            const creatingNewAccount = Boolean(v.creatingNew && !v.selectedProfileId && !v.editingProfileId);
            if (!creatingNewAccount || (!v.newAccount?.vatRegistrationNumber?.trim() && billing.newAccount?.vatRegistrationNumber?.trim())) {
              if (vatRequirement && attachedDocs.some((d) => d.requirementId === vatRequirement.id)) setVatDocument(undefined);
            }
          }}
          homeBillingAddress={opts.homeBillingAddress ? { installation: address } : undefined}
          vatDocumentRequirement={vatRequirement}
          vatDocument={vatRequirement ? attachedDocs.find((d) => d.requirementId === vatRequirement.id) : undefined}
          onVatDocumentChange={vatRequirement ? setVatDocument : undefined}
          customerName={(values.contact as GuidedContactValue | undefined)?.moiResult?.name}
          customerEmail={(() => {
            const c = values.contact as GuidedContactValue | undefined;
            return displayedEmail(c);
          })()}
          // A NEW account (a new customer, or one with no billing account yet) gets its credit limit in the Billing Details: the default for the segment, and the agent's choice from the values that apply.
          creditLimit={
            billing.creatingNew && !billing.selectedProfileId && nationality ? (
              <CreditLimitCard
                embedded
                nationality={nationality}
                accountType={accountTypeForJourney(typeof opts.journey === 'function' ? opts.journey(values) : (opts.journey ?? 'postpaid'))}
                customerSegment={eligibility?.segment}
                selected={billing.newAccount?.creditLimitQar}
                onChange={(limit) => setValue('billingAccount', { ...billing, newAccount: { ...billing.newAccount, creditLimitQar: limit } })}
              />
            ) : undefined
          }
          customerMobile={(() => {
            const phone = primaryContactMobile(values.contact as GuidedContactValue | undefined);
            // Masked the same way as the email when it came from NAS (the Contact page's rule).
            return displayedMobile(values.contact as GuidedContactValue | undefined) ?? (phone ? toLocalMsisdn(phone) : undefined);
          })()}
        />
        </>
      );
    },
    isValid: (values) => {
      const billing = (values.billingAccount as BillingAccountValue) ?? {};
      if (!isBillingAccountValid(billing)) return false;
      // A home account's own billing address (the box unticked) needs its zone, street, building and unit.
      if (opts.homeBillingAddress && billing.creatingNew && !billing.selectedProfileId && billing.newAccount?.sameAsInstallation === false && !billing.newAccount.existingAddressLine) {
        const g = billing.newAccount.billingAddress;
        if (!(g?.zone?.trim() && g.streetNo?.trim() && g.buildingNo?.trim() && g.aptFlatUnit?.trim())) return false;
      }
      // A VAT registration number on a new account needs its supporting document before the journey goes on.
      if (billing.creatingNew && !billing.selectedProfileId && !billing.editingProfileId && billing.newAccount?.vatRegistrationNumber?.trim()) {
        const req = requirementForCondition('vat-registration');
        const docs = (values.caf as { additionalDocuments?: AdditionalDocument[] } | undefined)?.additionalDocuments ?? [];
        if (req && !docs.some((d) => d.requirementId === req.id)) return false;
      }
      return true;
    },
  };
}
