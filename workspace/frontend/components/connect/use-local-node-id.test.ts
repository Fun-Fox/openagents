// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { forgetLocalNode, readLocalNode, rememberLocalNode } from './use-local-node-id';

// Node's native localStorage can shadow jsdom's storage in newer runtimes.
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  });
});

it('reads back the node this browser paired', () => {
  expect(readLocalNode('ws-1')).toBeNull();
  rememberLocalNode('ws-1', 'node-1');
  expect(readLocalNode('ws-1')).toBe('node-1');
});

it('keeps each workspace apart', () => {
  rememberLocalNode('ws-1', 'node-1');
  rememberLocalNode('ws-2', 'node-2');
  expect(readLocalNode('ws-1')).toBe('node-1');
  expect(readLocalNode('ws-2')).toBe('node-2');
});

it('clears only the device it was asked to forget', () => {
  rememberLocalNode('ws-1', 'node-1');
  forgetLocalNode('ws-1', 'node-other');
  expect(readLocalNode('ws-1')).toBe('node-1');
  forgetLocalNode('ws-1', 'node-1');
  expect(readLocalNode('ws-1')).toBeNull();
});
