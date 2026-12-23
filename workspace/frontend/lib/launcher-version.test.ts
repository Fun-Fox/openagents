import { afterEach, expect, it } from 'vitest';
import { expectedLauncherVersion, launcherOutdated } from './launcher-version';

afterEach(() => { delete process.env.NEXT_PUBLIC_LAUNCHER_VERSION; });

it('flags a device whose connector is older than the deployment expects', () => {
  expect(launcherOutdated('0.2.276', '0.2.279')).toBe(true);
  expect(launcherOutdated('v0.2.276', '0.2.279')).toBe(true);
  expect(launcherOutdated('0.1.999', '0.2.0')).toBe(true);
  expect(launcherOutdated('0.2', '0.2.1')).toBe(true);
});

it('leaves a current or hand-updated device alone', () => {
  expect(launcherOutdated('0.2.279', '0.2.279')).toBe(false);
  expect(launcherOutdated('0.2.281', '0.2.279')).toBe(false);
  expect(launcherOutdated('1.0.0', '0.9.9')).toBe(false);
});

it('says nothing it cannot stand behind', () => {
  // No pinned expectation, no reported version, or something unreadable.
  expect(launcherOutdated('0.2.1', '')).toBe(false);
  expect(launcherOutdated(null, '0.2.279')).toBe(false);
  expect(launcherOutdated('', '0.2.279')).toBe(false);
  expect(launcherOutdated('nightly', '0.2.279')).toBe(false);
});

it('reads the pinned version from the build, without a leading v', () => {
  process.env.NEXT_PUBLIC_LAUNCHER_VERSION = 'v0.2.279';
  expect(expectedLauncherVersion()).toBe('0.2.279');
  process.env.NEXT_PUBLIC_LAUNCHER_VERSION = '';
  expect(expectedLauncherVersion()).toBe('');
});
