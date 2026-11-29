import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, load, close } from './harness.mjs';

// "Start a New Connection" from a customer's Actions menu keeps that customer for the whole journey: it opens their Existing Customer route, never the plain New Customer /start-connection.
let launchMod;
before(async () => {
  await boot();
  launchMod = await load('/src/navigation/customerLaunch.ts');
});
after(close);

const launch = launchMod2 => launchMod2.launchFor('CUST-3071', 'Khalifa Abdullah Saeed Al-Mohannadi');

test('the New Connections entry opens the launching customer\'s Existing Customer route', () => {
  const l = launch(launchMod);
  const out = launchMod.resolveAction({ key: 'new-connections', label: 'Start a New Connection', to: '/start-connection' }, l);
  assert.equal(out.kind, 'navigate');
  assert.equal(out.to, '/start-connection/existing/CUST-3071');
  assert.equal(out.state.startFresh, true);
  assert.equal(out.state.launch.customerId, 'CUST-3071');
});

test('a role on the hub of cards (/new-connections) keeps its own destination and carries the launch', () => {
  const out = launchMod.resolveAction({ key: 'new-connections', label: 'New Connections', to: '/new-connections' }, launch(launchMod));
  assert.equal(out.to, '/new-connections');
  assert.equal(out.state.launch.customerId, 'CUST-3071');
});

test('other actions are untouched', () => {
  const out = launchMod.resolveAction({ key: 'mobile.plans-numbers', label: 'Plans & Numbers', to: '/mobile/plans-numbers' }, launch(launchMod));
  assert.equal(out.to, '/mobile/plans-numbers');
});
