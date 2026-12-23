// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { DeploymentUpdate } from './deployment-update';

const state = vi.hoisted(() => ({ reload: vi.fn() }));
vi.mock('@/lib/page-reload', () => ({ reloadPage: state.reload }));
vi.mock('@/lib/i18n', () => ({ useT: () => (key: string) => key }));

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

let root: Root;
let builds: string[];

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  document.body.innerHTML = '';
  state.reload.mockClear();
});

/** Renders the watcher; each /api/version answer is the next build in `builds`. */
async function mount(...answers: string[]) {
  builds = [...answers];
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({ build: builds.length > 1 ? builds.shift() : builds[0] }),
  })));
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(React.createElement(DeploymentUpdate)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

/** The next check, which a visible tab performs when it comes back. */
async function checkAgain() {
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function button(label: string): HTMLButtonElement {
  return [...document.querySelectorAll('button')].find((node) => node.textContent === label) as HTMLButtonElement;
}

it('says nothing while the tab is already on the live build', async () => {
  await mount('build-a');
  await checkAgain();
  expect(document.body.textContent).not.toContain('deploymentUpdate.ready');
  expect(state.reload).not.toHaveBeenCalled();
});

it('pops up a dialog when a new deployment is live, and refreshes when confirmed', async () => {
  await mount('build-a', 'build-b');
  expect(document.body.textContent).not.toContain('deploymentUpdate.ready');
  await checkAgain();
  expect(document.body.textContent).toContain('deploymentUpdate.ready');
  expect(state.reload).not.toHaveBeenCalled();
  await act(async () => button('deploymentUpdate.refresh').click());
  expect(state.reload).toHaveBeenCalledTimes(1);
});

it('stays quiet for that build after the person picks "later"', async () => {
  await mount('build-a', 'build-b');
  await checkAgain();
  await act(async () => button('deploymentUpdate.later').click());
  expect(state.reload).not.toHaveBeenCalled();
  await checkAgain();
  expect(document.body.textContent).not.toContain('deploymentUpdate.ready');
});
