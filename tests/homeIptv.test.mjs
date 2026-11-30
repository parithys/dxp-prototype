import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { boot, load, close } from './harness.mjs';

let addonSummaryLabel, includedStbChargeQar, extraStbChargeQar, extraStbCount, iptvOneTimeLines, isIptvComplete, MAX_EXTRA_STBS;
before(async () => {
  await boot();
  ({ addonSummaryLabel } = await load('/src/components/patterns/checkoutSummaryRows.ts'));
  ({ includedStbChargeQar, extraStbChargeQar, extraStbCount, iptvOneTimeLines, isIptvComplete, MAX_EXTRA_STBS } = await load('/src/engines/homeIptv.ts'));
});
after(close);

const bundle = { stb: { included: true, litePriceQAR: 50, premiumPriceQAR: 150 }, extraStbPriceQAR: 199 };

test('the STB that comes with a bundle is charged by its own terms; no box and a bundle without one are free', () => {
  assert.equal(includedStbChargeQar(bundle, { enabled: true, stb: 'premium' }), 150);
  assert.equal(includedStbChargeQar(bundle, { enabled: true, stb: 'lite' }), 50);
  assert.equal(includedStbChargeQar(bundle, { enabled: true, stb: 'none' }), 0);
  assert.equal(includedStbChargeQar({ stb: { included: false, litePriceQAR: 50, premiumPriceQAR: 150 } }, { enabled: true, stb: 'premium' }), 0);
});

test('additional physical STBs are chargeable once a Premium or Lite STB is chosen, capped, and not asked (so not charged) with no STB', () => {
  for (const stb of ['premium', 'lite']) assert.equal(extraStbChargeQar(bundle, { enabled: true, stb, extraStbs: 2 }), 398);
  assert.equal(extraStbChargeQar(bundle, { enabled: true, stb: 'none', extraStbs: 2 }), 0, 'no STB: no question, no charge');
  assert.equal(extraStbChargeQar(bundle, { enabled: true, extraStbs: 2 }), 0, 'no box chosen yet');
  assert.equal(extraStbCount({ enabled: true, stb: 'lite', extraStbs: 99 }), MAX_EXTRA_STBS);
  assert.equal(extraStbCount({ enabled: true, stb: 'lite', extraStbs: -3 }), 0);
  assert.equal(extraStbChargeQar(bundle, { enabled: true, stb: 'lite', extraStbs: 0 }), 0);
});

test('one-time lines: the chargeable box and the additional boxes; nothing when IPTV is off', () => {
  assert.deepEqual(iptvOneTimeLines(bundle, { enabled: true, stb: 'lite', extraStbs: 1 }).map((l) => l.amountQAR), [50, 199]);
  assert.deepEqual(iptvOneTimeLines(bundle, { enabled: true, stb: 'none', extraStbs: 0 }), []);
  assert.deepEqual(iptvOneTimeLines(bundle, { enabled: false, stb: 'lite', extraStbs: 1 }), []);
});

test('IPTV is complete when off, or with a bundle, the box choice (if offered) and - after a Premium or Lite STB only - its serial number and, if additional boxes were requested, their serial numbers (the page no longer asks)', () => {
  assert.equal(isIptvComplete(undefined), true);
  assert.equal(isIptvComplete({ enabled: false }), true);
  assert.equal(isIptvComplete({ enabled: true }), true, 'IPTV is optional: the switch on with no bundle chosen never holds Continue');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true }), false, 'no box choice');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'lite' }), false, 'a box with no serial number');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'premium', stbSerial: '   ' }), false, 'a blank serial number is none');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'lite', stbSerial: 'STB1' }), true, 'a box and its serial: no additional boxes asked');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'lite', stbSerial: 'STB1', extraStbs: 0 }), true);
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'premium', stbSerial: 'STB2', extraStbs: 2 }), false, 'additional boxes need their serial numbers');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'premium', stbSerial: 'STB2', extraStbs: 2, extraStbSerials: ['STB3'] }), false, 'one of two serials');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'premium', stbSerial: 'STB2', extraStbs: 2, extraStbSerials: ['STB3', ' '] }), false, 'a blank serial is none');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'premium', stbSerial: 'STB2', extraStbs: 2, extraStbSerials: ['STB3', 'STB4'] }), true);
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'premium', stbSerial: 'STB2', extraStbs: 1, extraStbSerials: ['STB3', 'STB4'] }), true, 'only the first extraStbs are read');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: true, stb: 'none' }), true, 'no STB: nothing more to ask');
  assert.equal(isIptvComplete({ enabled: true, bundleId: 'B', stbOffered: false }), true, 'a bundle with no STB');
});

test('every home IPTV bundle record states its STB terms and extra-box price, and shares one exclusive group (one bundle at a time)', () => {
  const rows = JSON.parse(fs.readFileSync('public/mock-data/addons-discounts.json', 'utf8')).filter((a) => a.addonCategory === 'IPTV' && a.planId);
  assert.ok(rows.length > 50);
  for (const r of rows) {
    assert.equal(r.exclusiveGroup, 'home-iptv-bundle', r.addonDiscountId);
    assert.equal(typeof r.stb?.included, 'boolean', r.addonDiscountId);
    assert.ok(r.extraStbPriceQAR > 0, `${r.addonDiscountId}: additional boxes are chargeable`);
  }
  assert.ok(rows.some((r) => r.stb.included && r.stb.premiumPriceQAR === 0), 'a bundle with a free box');
  assert.ok(rows.some((r) => r.stb.included && r.stb.premiumPriceQAR > 0), 'a bundle with a chargeable box');
  // Every OSNTV bundle offers a box: a Triple Play plan needs one, so none is sold without.
  assert.ok(rows.every((r) => r.stb.included), 'every bundle offers a set-top box');
});

test('a Triple Play plan has IPTV on without the switch, and a bundle is optional; a Dual Play plan must enable it first', () => {
  assert.equal(isIptvComplete({ enabled: true, planIncluded: true }), true);
  assert.equal(isIptvComplete({ enabled: true, planIncluded: true, bundleId: 'B', stbOffered: true }), false, 'a chosen bundle still needs its box choice');
  assert.equal(isIptvComplete({ enabled: true }), true, 'a Dual Play plan: the switch on with no bundle is still complete (nothing added)');
  const step = fs.readFileSync('src/capabilities/AddonsSelection/HomeAddonsStep.tsx', 'utf8');
  assert.match(step, /triple \? undefined : <IptvEnable/);
});

test('the checkout and CAF read a home add-on back with its lock-in; an add-on that states none (postpaid) reads as before', () => {
  assert.equal(addonSummaryLabel({ name: 'Wi-Fi Extender', mrcQAR: 25, lockInMonths: 12 }), 'Wi-Fi Extender (QAR 25/mo, 12-month lock-in)');
  assert.equal(addonSummaryLabel({ name: 'Voicemail', mrcQAR: 0, lockInMonths: 0 }), 'Voicemail (QAR 0/mo, no lock-in)');
  assert.equal(addonSummaryLabel({ name: 'Data Pack', mrcQAR: 30 }), 'Data Pack (QAR 30/mo)');
});

test('a Dual Play plan has no IPTV tab and no IPTV add-on; a Triple Play plan keeps both', () => {
  const step = fs.readFileSync('src/capabilities/AddonsSelection/HomeAddonsStep.tsx', 'utf8');
  assert.match(step, /const dual = homePlayOf\(plan\) === 'double' \|\| plan\?\.type === 'FWA 5G Home Plan';/);
  assert.match(step, /homeTabs=\{dual \? HOME_ADDON_TABS\.filter\(\(t\) => t !== 'IPTV'\) : HOME_ADDON_TABS\} hiddenCategories=\{dual \? \['IPTV'\] : undefined\}/);
  const picker = fs.readFileSync('src/capabilities/AddonsSelection/AddonsPicker.tsx', 'utf8');
  assert.match(picker, /filter\(\(a\) => !a\.addonCategory \|\| !hiddenCategories\?\.includes\(a\.addonCategory\)\)/);
});

test('the set-top box is chosen inside the chosen bundle\'s own card: no side drawer, "Choose STB: [Lite] [Premium]" there', () => {
  const panel = fs.readFileSync('src/capabilities/AddonsSelection/HomeIptvPanels.tsx', 'utf8');
  assert.ok(!/Drawer/.test(panel), 'the drawer is gone');
  // One row - "Choose STB:" and a [Lite] [Premium] toggle - not a card each.
  assert.match(panel, /Choose STB:/);
  assert.match(panel, /\{ key: 'lite', label: 'Lite' \},\s*\{ key: 'premium', label: 'Premium' \}/);
  assert.match(panel, /if \(!terms\?\.included\) return null;/);
  const step = fs.readFileSync('src/capabilities/AddonsSelection/HomeAddonsStep.tsx', 'utf8');
  assert.match(step, /cardExtra: \(a: AddonProduct\) => \(selection\.enabled && onIptvChange && chosen && a\.productId === chosen\.productId \? <IptvStbChoices/);
  const picker = fs.readFileSync('src/capabilities/AddonsSelection/AddonsPicker.tsx', 'utf8');
  assert.match(picker, /const extra = selected \? slot\?\.cardExtra\?\.\(a\) : undefined;/);
});

test('the box choice is Lite or Premium only (the OSN App is included, so no App Only option); nothing selected is the default, and no quantity is asked without a box', () => {
  const panel = fs.readFileSync('src/capabilities/AddonsSelection/HomeIptvPanels.tsx', 'utf8');
  assert.match(panel, /\{ key: 'lite', label: 'Lite' \},\s*\{ key: 'premium', label: 'Premium' \}/);
  assert.doesNotMatch(panel, /label: 'App Only'/);
  assert.match(panel, /active=\{selection\.stb === 'none' \? undefined : selection\.stb\}/);
  const picker = fs.readFileSync('src/capabilities/AddonsSelection/AddonsPicker.tsx', 'utf8');
  assert.match(picker, /a\.osnAppIncluded === true && <span className="badge badge-success mt-1">OSN App Included<\/span>/);
  // Only the Lite Pack Free carries it (the Premium and HBB bundles do not).
  const recs = JSON.parse(fs.readFileSync('public/mock-data/addons-discounts.json', 'utf8'));
  assert.ok(recs.some((r) => r.osnAppIncluded));
  assert.ok(recs.filter((r) => r.osnAppIncluded).every((r) => r.name === 'OSNTV Lite Pack Free'));
  // The Quantity row is only for a Lite or Premium box.
  assert.match(panel, /\(selection\.stb === 'lite' \|\| selection\.stb === 'premium'\) && \(\s*<div className="row gap-3">\s*<span[^>]*>Quantity/);
});

test('the chosen IPTV bundle\'s card shows what is payable for its set-top box choice (type and quantity) instead of "Free"', () => {
  // The sum the card shows is the engine's own one-time lines: the first box by its type, and each additional box.
  const b = { stb: { included: true, litePriceQAR: 0, premiumPriceQAR: 150 }, extraStbPriceQAR: 199 };
  const total = (sel) => iptvOneTimeLines(b, { enabled: true, ...sel }).reduce((sum, l) => sum + l.amountQAR, 0);
  assert.equal(total({ stb: 'none' }), 0);
  assert.equal(total({ stb: 'lite', extraStbs: 0 }), 0, 'a free Lite box: still free');
  assert.equal(total({ stb: 'premium', extraStbs: 0 }), 150);
  assert.equal(total({ stb: 'premium', extraStbs: 2 }), 150 + 2 * 199, 'quantity 3');
  assert.equal(total({ stb: 'lite', extraStbs: 2 }), 2 * 199, 'quantity 3 of the free box: the two additional ones');
  const step = fs.readFileSync('src/capabilities/AddonsSelection/HomeAddonsStep.tsx', 'utf8');
  assert.match(step, /cardCharge: \(a: AddonProduct\) => \(selection\.enabled && chosen && a\.productId === chosen\.productId \? iptvOneTimeLines\(chosen, selection\)/);
  const picker = fs.readFileSync('src/capabilities/AddonsSelection/AddonsPicker.tsx', 'utf8');
  assert.match(picker, /oneTime > 0 \? \(\s*<>\s*<p className="title title-xl leading-none whitespace-nowrap">QAR \{formatAmount\(oneTime\)\}/);
});

test('a physical Lite box is a chargeable add-on: every IPTV bundle that comes with a box states a Lite price above zero (demo QAR 99), and it is a one-time order line', () => {
  const rows = JSON.parse(fs.readFileSync('public/mock-data/addons-discounts.json', 'utf8')).filter((a) => a.addonCategory === 'IPTV' && a.stb?.included);
  assert.ok(rows.length > 0);
  for (const r of rows) assert.ok(r.stb.litePriceQAR > 0, `${r.planId} ${r.name}`);
  const b = { stb: { included: true, litePriceQAR: 99, premiumPriceQAR: 150 }, extraStbPriceQAR: 199 };
  assert.deepEqual(iptvOneTimeLines(b, { enabled: true, stb: 'lite' }).map((l) => [l.key, l.label, l.amountQAR]), [['iptv-stb', 'IPTV Lite STB', 99]]);
  assert.equal(iptvOneTimeLines(b, { enabled: true, stb: 'none' }).length, 0, 'App Only has no box to charge');
});

test('multi-room boxes follow the chosen type: Lite -> Lite, Premium -> Premium (the line, the notes and the serial prompts all name it)', () => {
  const b = { stb: { included: true, litePriceQAR: 99, premiumPriceQAR: 150 }, extraStbPriceQAR: 199 };
  assert.ok(iptvOneTimeLines(b, { enabled: true, stb: 'lite', extraStbs: 2 }).some((l) => l.label === 'IPTV Additional Lite STB x 2' && l.amountQAR === 398));
  assert.ok(iptvOneTimeLines(b, { enabled: true, stb: 'premium', extraStbs: 1 }).some((l) => l.label === 'IPTV Additional Premium STB x 1' && l.amountQAR === 199));
  const panel = fs.readFileSync('src/capabilities/AddonsSelection/HomeIptvPanels.tsx', 'utf8');
  assert.match(panel, /Additional \$\{boxType\} STB \$\{i \+ 1\} Serial Number/);
  assert.match(panel, /Additional \{boxType\} boxes: QAR/);
});

test('"Lifetime" is not shown on add-ons: a duration appears only when the record defines a validity period', async () => {
  const m = await load('/src/engines/addonCategories.ts');
  assert.equal(m.freePeriodLabel({ lifetime: true }), undefined);
  assert.equal(m.freePeriodLabel(undefined), undefined);
  assert.equal(m.freePeriodLabel({ months: 12 }), 'Free for 12 months');
  assert.equal(m.freePeriodLabel({ days: 7 }), 'Free for 7 days');
  assert.doesNotMatch(fs.readFileSync('src/capabilities/AddonsSelection/AddonsPicker.tsx', 'utf8'), /Lifetime ·/, 'the Speed Booster toggle says Recurring');
});

test('the IPTV bundle starts as App Only wherever it was chosen (the step sets it, not only the IPTV tab), and Lite / Premium are charged', () => {
  const step = fs.readFileSync('src/capabilities/AddonsSelection/HomeAddonsStep.tsx', 'utf8');
  assert.match(step, /stb: offered \? 'none' : undefined/);
  assert.match(step, /chosenBundleId === iptv\?\.bundleId\) return/);
  // The Triple Play "OSNTV Lite Pack Free": the bundle is free, the boxes are not.
  const rec = JSON.parse(fs.readFileSync('public/mock-data/addons-discounts.json', 'utf8')).find((r) => r.name === 'OSNTV Lite Pack Free' && r.stb);
  assert.equal(includedStbChargeQar(rec, { enabled: true, stb: 'none' }), 0);
  assert.ok(includedStbChargeQar(rec, { enabled: true, stb: 'lite' }) > 0);
  assert.ok(includedStbChargeQar(rec, { enabled: true, stb: 'premium' }) > 0);
});

test('a new activation is offered no Migration or Upgrade IPTV bundle: the records name their scenario and the Add-ons page leaves those scenarios out', () => {
  const recs = JSON.parse(fs.readFileSync('public/mock-data/addons-discounts.json', 'utf8')).filter((r) => r.addonCategory === 'IPTV');
  // Independent expectation: which names are a migration or an upgrade.
  const expected = { 'OSNTV Lite Migration': 'migration', 'OSNTV Lite Migration HBB': 'migration', 'OSNTV Premium upgrade': 'upgrade', 'OSNTV Premium upgrade HBB': 'upgrade' };
  for (const r of recs) assert.equal(r.journeyScenario, expected[r.name], r.name);
  assert.ok(recs.some((r) => !r.journeyScenario), 'the new-activation bundles remain');
  const step = fs.readFileSync('src/capabilities/AddonsSelection/HomeAddonsStep.tsx', 'utf8');
  assert.match(step, /NEW_ACTIVATION_EXCLUDES = \['migration', 'upgrade'\]/);
  assert.match(step, /excludeScenarios=\{NEW_ACTIVATION_EXCLUDES\}/);
  const picker = fs.readFileSync('src/capabilities/AddonsSelection/AddonsPicker.tsx', 'utf8');
  assert.match(picker, /!d\.journeyScenario \|\| !excludeScenarios\?\.includes\(d\.journeyScenario\)/);
});

test('switching between Lite and Premium resets the new box type: no additional boxes, no serials carried over', () => {
  const panel = fs.readFileSync('src/capabilities/AddonsSelection/HomeIptvPanels.tsx', 'utf8');
  assert.match(panel, /\{ \.\.\.selection, stb: key as StbChoice, stbSerial: undefined, extraStbs: 0, extraStbSerials: undefined \}/);
  // What the reset leaves: one box (the chosen type), no additional charge.
  const b = { stb: { included: true, litePriceQAR: 99, premiumPriceQAR: 150 }, extraStbPriceQAR: 199 };
  assert.equal(extraStbCount({ enabled: true, stb: 'premium', extraStbs: 0 }), 0);
  assert.equal(extraStbChargeQar(b, { enabled: true, stb: 'premium', extraStbs: 0 }), 0);
});
