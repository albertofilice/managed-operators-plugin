import './sdkStub';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  clusterCompatibility,
  formatPhaseDate,
  isOpenShift5OrLater,
  lifecyclePath,
  majorMinor,
  supportPhase,
  type PackageLifecycle,
} from '../../src/utils/lifecycle';
import { clusterVersions, openShift5Clusters } from '../../src/utils/clusterVersions';

const data: PackageLifecycle = {
  package: 'lvms-operator',
  versions: [
    {
      name: '5.0',
      phases: [
        { name: 'Maintenance support', startDate: '2027-06-01', endDate: '2027-11-30' },
        { name: 'Full support', startDate: '2026-11-01', endDate: '2027-05-31' },
      ],
      platformCompatibility: [{ name: 'openshift', versions: ['5.0', '5.1'] }],
    },
  ],
};

test('major.minor tolerates a leading v and build suffixes', () => {
  assert.equal(majorMinor('v5.0.0-202612101541'), '5.0');
  assert.equal(majorMinor('5.0.6'), '5.0');
  assert.equal(majorMinor('—'), undefined);
  assert.equal(majorMinor(undefined), undefined);
});

test('columns only from OpenShift 5', () => {
  assert.equal(isOpenShift5OrLater('5.0.6'), true);
  assert.equal(isOpenShift5OrLater('4.22.20'), false);
  assert.equal(isOpenShift5OrLater(undefined), false);
});

test('compatibility matches the operator minor against the cluster minor', () => {
  assert.equal(clusterCompatibility(data, 'v5.0.2', '5.0.6'), 'compatible');
  assert.equal(clusterCompatibility(data, 'v5.0.2', '5.2.0'), 'incompatible');
  assert.equal(clusterCompatibility(data, 'v4.22.0', '5.0.6'), 'no-data');
  assert.equal(clusterCompatibility(null, 'v5.0.2', '5.0.6'), 'no-data');
  assert.equal(clusterCompatibility(data, 'v5.0.2', undefined), 'no-data');
});

test('support phase is the one covering today, whole end day included', () => {
  const at = (d: Date) => supportPhase(data, 'v5.0.2', d);
  const full = at(new Date(2027, 4, 31, 23, 0));
  assert.equal(full.status === 'active' && full.phase.name, 'Full support');
  const maint = at(new Date(2027, 5, 1, 0, 30));
  assert.equal(maint.status === 'active' && maint.phase.name, 'Maintenance support');
  assert.equal(at(new Date(2029, 0, 1)).status, 'self-support');
  assert.equal(supportPhase(data, 'v4.0.0').status, 'no-data');
});

test('path escapes its segments', () => {
  assert.equal(
    lifecyclePath('openshift-marketplace', 'redhat-operators', 'a/b'),
    '/api/olm/lifecycle/openshift-marketplace/redhat-operators/a%2Fb',
  );
});

test('cluster versions come from the ManagedCluster label', () => {
  const v = clusterVersions([
    { metadata: { name: 'a', labels: { openshiftVersion: '5.0.6' } } },
    { metadata: { name: 'b', labels: { openshiftVersion: '4.22.1' } } },
    { metadata: { name: 'c' } },
  ]);
  assert.deepEqual(v, { a: '5.0.6', b: '4.22.1' });
  assert.deepEqual([...openShift5Clusters(v)], ['a']);
});

test('phase dates are written like the console, without shifting the day', () => {
  assert.equal(formatPhaseDate('2027-11-30', 'en-US'), 'Nov 30, 2027');
});
