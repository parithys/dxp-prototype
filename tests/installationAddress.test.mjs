import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { boot, load, close } from './harness.mjs';

// New Home Connection's Installation Address: after Number Selection (Fibre) / SIM Selection (FWA); populated from RFS data or UIM for the selected KID (read-only), else captured manually.
globalThis.window.addEventListener ??= () => {};
globalThis.window.removeEventListener ??= () => {};
let addr, steps, rfs, data;
before(async () => {
  await boot();
  await import('dxp-ui');
  addr = await load('/src/modules/fixed-line-fibre/fixedActivation/installationAddress.ts');
  steps = await load('/src/modules/fixed-line-fibre/fixedActivation/fixedSteps.tsx');
  rfs = await load('/src/modules/new-connection/rfsStart.ts');
  data = await load('/src/data/reference/serviceAvailabilityData.ts');
});
after(close);

const handOff = (service, status, kid) => rfs.rfsDraftValues({ service, status, kid, buildingName: 'x', address: { zone: '55', streetNo: '830', buildingNo: '12', aptFlatUnit: kid ? '101' : undefined, city: 'Al Waab' } });

test('the step follows Number Selection for Fibre and SIM Selection for FWA, and only an order that came from Check RFS has it', () => {
  const keys = steps.fixedLineSteps().map((s) => s.key);
  assert.ok(keys.indexOf('installationAddress') > keys.indexOf('number'));
  assert.equal(keys.indexOf('installationAddress'), keys.indexOf('fwaSim') + 1, 'straight after the (FWA-only) SIM Selection page, which follows the number');
  assert.ok(keys.indexOf('installationAddress') < keys.indexOf('checkout'));
  const step = steps.fixedLineSteps().find((s) => s.key === 'installationAddress');
  assert.equal(step.label, 'Service/Installation Address');
  assert.equal(step.skip({}), true);
  assert.equal(step.skip(handOff('fibre', 'RFS_UNLIMITED', 'KID-55830120-101')), false);
});

test('a selected KID populates the whole address from the RFS data, and UIM adds what it holds for that KID', () => {
  const values = handOff('fibre', 'RFS_UNLIMITED', 'KID-55830120-101');
  const r = addr.resolveInstallationAddress(values);
  assert.equal(r.mode, 'populated');
  assert.equal(r.source, 'RFS');
  assert.deepEqual([r.address.zone, r.address.streetNo, r.address.buildingNo, r.address.aptFlatUnit, r.address.floor, r.address.area], ['55', '830', '12', '101', '1', 'Al Waab']);
  assert.equal(r.address.kidLocationId, 'KID-55830120-101');
  const withUim = addr.resolveInstallationAddress(values, [{ id: 'KID-55830120-101', poBox: '24501', city: 'Doha', country: 'Qatar' }]);
  assert.equal(withUim.source, 'UIM');
  assert.deepEqual([withUim.address.poBox, withUim.address.city, withUim.address.country], ['24501', 'Doha', 'Qatar']);
  assert.equal(addr.isInstallationAddressValid(values), true, 'nothing left to ask');
});

test('every KID of the RFS data populates an address whose Area is its building\'s', () => {
  for (const b of data.AVAILABILITY_BUILDINGS) for (const u of b.units) {
    const r = addr.resolveInstallationAddress({ rfsCheck: { kid: u.kid } });
    assert.equal(r.mode, 'populated', u.kid);
    assert.equal(r.address.area, b.area, u.kid);
    assert.equal(r.address.aptFlatUnit, u.unit, u.kid);
  }
});

test('with no KID the address is the check\'s own: ZSB from Check RFS, the Area derived from it, and no unit asked for (it is optional on Check RFS)', () => {
  const v = handOff('fibre', 'RFS_UNLIMITED', undefined);
  const r = addr.resolveInstallationAddress(v);
  assert.equal(r.mode, 'manual');
  assert.equal(r.address.area, 'Al Waab', 'derived from Zone 55 / Street 830 / Building 12');
  assert.equal(addr.isInstallationAddressValid(v), true, 'no unit needed');
  assert.equal(addr.isInstallationAddressValid({ ...v, address: { ...v.address, aptFlatUnit: '4B', buildingNo: '' } }), false, 'ZSB is the check\'s');
});

test('the Area follows the Zone, Street and Building: each RFS building gives its own area, an unknown ZSB gives none', () => {
  for (const b of data.AVAILABILITY_BUILDINGS) assert.equal(addr.deriveArea({ zone: b.zone, streetNo: b.street, buildingNo: b.building }), b.area, b.name);
  assert.equal(addr.deriveArea({ zone: '1', streetNo: '2', buildingNo: '3' }), undefined);
  assert.equal(addr.deriveArea({ zone: '55' }), undefined);
});

test('the view: the identifiers and what RFS states are read-only, the rest is the agent\'s to fill in, and there is no Address Description field (it is given on Check RFS)', () => {
  const view = fs.readFileSync('src/modules/fixed-line-fibre/fixedActivation/InstallationAddressView.tsx', 'utf8');
  for (const l of ['Kahramaa Meter ID', 'Vodafone Premise ID', 'Zone Number', 'Street Number', 'Building Number', 'Area', 'Unit Number / Apartment Number / Flat Number', 'Floor', 'PO Number', 'City', 'Country']) assert.match(view, new RegExp(`label="${l.replace(/[/]/g, '\\/')}"`), l);
  assert.doesNotMatch(view, /Address Description|<Textarea/);
  for (const l of ['Kahramaa Meter ID', 'Vodafone Premise ID', 'Zone Number', 'Street Number', 'Building Number', 'Area']) assert.match(view, new RegExp(`<Input label="${l}"( required)? readOnly value=`), `${l} is never typed`);
  for (const f of ['aptFlatUnit', 'floor', 'poBox']) assert.match(view, new RegExp(`readOnly=\\{locked\\('${f}'\\)\\}`), `${f} is read-only only when RFS / UIM state it`);
  assert.match(view, /locked\('city'\) \?/);
  assert.match(view, /locked\('country'\) \?/);
});

test('which fields are read-only: always the check\'s (Zone, Street, Building, Area, the identifiers); the others only when RFS / UIM state them', () => {
  const kid = handOff('fibre', 'RFS_UNLIMITED', 'KID-55830120-101');
  const fields = (v, uim) => [...addr.statedAddressFields(v, uim)].sort();
  assert.deepEqual(fields(kid), ['aptFlatUnit', 'area', 'buildingNo', 'floor', 'kidLocationId', 'streetNo', 'vodafoneId', 'zone'], 'RFS names the unit and its floor; city, PO Number and country are the agent\'s');
  assert.deepEqual(fields(kid, [{ id: 'KID-55830120-101', poBox: '24501', city: 'Doha', country: 'Qatar' }]), ['aptFlatUnit', 'area', 'buildingNo', 'city', 'country', 'floor', 'kidLocationId', 'poBox', 'streetNo', 'vodafoneId', 'zone'], 'UIM states them');
  assert.deepEqual(fields(handOff('fibre', 'RFS_UNLIMITED', undefined)), ['area', 'buildingNo', 'kidLocationId', 'streetNo', 'vodafoneId', 'zone'], 'no KID: only the check\'s own');
});

test('what the agent fills in is kept, and what RFS / UIM state always wins', () => {
  const kid = handOff('fibre', 'RFS_UNLIMITED', 'KID-55830120-101');
  const typed = { ...kid, address: { ...kid.address, poBox: '999', city: 'Doha', aptFlatUnit: 'WRONG', floor: '9' } };
  const r = addr.resolveInstallationAddress(typed);
  assert.deepEqual([r.address.poBox, r.address.city], ['999', 'Doha'], 'the gaps keep what was typed');
  assert.deepEqual([r.address.aptFlatUnit, r.address.floor], ['101', '1'], 'the RFS unit and floor are the unit\'s own');
  assert.equal(addr.resolveInstallationAddress(typed, [{ id: 'KID-55830120-101', poBox: '24501' }]).address.poBox, '24501', 'UIM, once it states one, wins');
  const manual = handOff('fibre', 'RFS_UNLIMITED', undefined);
  const m = addr.resolveInstallationAddress({ ...manual, address: { ...manual.address, aptFlatUnit: '4B', city: 'Doha' } });
  assert.deepEqual([m.mode, m.address.aptFlatUnit, m.address.city, m.address.area], ['manual', '4B', 'Doha', 'Al Waab']);
});

test('the Address Description given on Check RFS goes into the draft address and is kept (it wins over UIM\'s) when the KID populates the address', () => {
  const given = rfs.rfsDraftValues({ service: 'fibre', status: 'RFS_UNLIMITED', kid: 'KID-55830120-101', buildingName: 'x', address: { zone: '55', streetNo: '830', buildingNo: '12', aptFlatUnit: '101', city: 'Al Waab', addressLine: '  Near City Center Mall  ' } });
  assert.equal(given.address.addressLine, 'Near City Center Mall', 'trimmed');
  assert.equal(handOff('fibre', 'RFS_UNLIMITED', 'KID-55830120-101').address.addressLine, undefined, 'none given, none stored');
  const r = addr.resolveInstallationAddress(given, [{ id: 'KID-55830120-101', addressLine: 'UIM description' }]);
  assert.equal(r.address.addressLine, 'Near City Center Mall');
  const noneGiven = addr.resolveInstallationAddress(handOff('fibre', 'RFS_UNLIMITED', 'KID-55830120-101'), [{ id: 'KID-55830120-101', addressLine: 'UIM description' }]);
  assert.equal(noneGiven.address.addressLine, 'UIM description', 'UIM still fills it when the agent gave none');
});

test('the address Check RFS identified is the confirmed one, with or without a KID: Continue passes the page over, and it stays in the rail to be viewed', () => {
  const step = steps.fixedLineSteps().find((s) => s.key === 'installationAddress');
  for (const kid of ['KID-55830120-101', undefined]) {
    const v = handOff('fibre', 'RFS_UNLIMITED', kid);
    assert.equal(addr.installationAddressConfirmed(v), true, String(kid));
    assert.equal(step.autoPass(v), true, String(kid));
    assert.equal(step.skip(v), false, 'passed over, not removed');
    assert.equal(step.isValid(v), true, 'and Continue from it is never blocked');
  }
  assert.equal(step.autoPass({}), false, 'nothing from Check RFS');
  assert.equal(typeof step.headless, 'function', 'the settler puts the address on the order when the page is passed over');
});

test('every KID of the RFS data is confirmed by Check RFS alone (conservation: none left to ask)', () => {
  for (const b of data.AVAILABILITY_BUILDINGS) for (const u of b.units) assert.equal(addr.installationAddressConfirmed({ rfsCheck: { kid: u.kid } }), true, u.kid);
});
