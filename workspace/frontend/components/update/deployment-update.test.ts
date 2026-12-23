// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { draftStore } from '@/components/chat/chat-message-cache';
import { DeploymentUpdate } from './deployment-update';

const state = vi.hoisted(() => ({ toast: vi.fn(), reload: vi.fn() }));
vi.mock('sonner', () => ({ toast: state.toast }));
vi.mock('@/lib/i18n', () => ({ useT: () => (key: string) => key }));
vi.mock('@/lib/page-reload', () => ({ reloadPage: state.reload }));

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

let root: Root;
let builds: string[];

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  for (const key of Object.keys(draftStore)) delete draftStore[key];
  document.body.innerHTML = '';
  state.toast.mockClear();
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

it('reloads by itself as soon as a different build is live', async () => {
  await mount('build-a', 'build-b');
  expect(state.reload).not.toHaveBeenCalled();
  await checkAgain();
  expect(state.reload).toHaveBeenCalledTimes(1);
  expect(state.toast).not.toHaveBeenCalled();
});

it('waits, and says why, while an unsent chat draft would be lost', async () => {
  draftStore['thread-1'] = 'half-written message';
  await mount('build-a', 'build-b');
  await checkAgain();
  expect(state.reload).not.toHaveBeenCalled();
  expect(state.toast).toHaveBeenCalledTimes(1);
});

it('reloads once that draft is cleared', async () => {
  draftStore['thread-1'] = 'half-written message';
  await mount('build-a', 'build-b');
  await checkAgain();
  delete draftStore['thread-1'];
  await checkAgain();
  expect(state.reload).toHaveBeenCalledTimes(1);
});

it('waits while a form in an open dialog is half filled in', async () => {
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  const title = document.createElement('input');
  title.value = '新建议题标题';
  dialog.append(title);
  document.body.append(dialog);
  await mount('build-a', 'build-b');
  await checkAgain();
  expect(state.reload).not.toHaveBeenCalled();
  expect(state.toast).toHaveBeenCalledTimes(1);
});
