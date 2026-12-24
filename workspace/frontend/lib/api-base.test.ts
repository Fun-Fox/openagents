import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApiBaseUrl, getProjectPreviewUrl } from './api-base';

afterEach(() => vi.unstubAllGlobals());

describe('workspace API transport', () => {
  it('follows the page origin in the browser, whatever was configured', () => {
    vi.stubGlobal('window', { location: { origin: 'https://172.25.0.30:8443' } });
    // The same origin proxies /v1, so a self-hosted deployment needs no API URL
    // baked in at build time.
    expect(getApiBaseUrl('https://workspace-endpoint.openagents.org')).toBe('https://172.25.0.30:8443');
    expect(getApiBaseUrl('')).toBe('https://172.25.0.30:8443');
  });

  it('resolves server-side to the configured endpoint, without a trailing slash', () => {
    vi.stubGlobal('window', undefined);
    expect(getApiBaseUrl('https://workspace-preview.openagents.org/')).toBe('https://workspace-preview.openagents.org');
    expect(getApiBaseUrl('https://internal.example/api')).toBe('https://internal.example/api');
  });

  it('falls back to the hosted endpoint server-side when nothing is configured', () => {
    vi.stubGlobal('window', undefined);
    expect(getApiBaseUrl('')).toBe('https://workspace-endpoint.openagents.org');
  });
});

describe('web project preview transport', () => {
  const path = '/v1/project-preview/test-ticket/pages/index.html';

  it('loads previews from the api base so relative assets resolve under it', () => {
    const base = 'https://workspace-endpoint.openagents.org';
    const preview = getProjectPreviewUrl(path, base);
    expect(preview).toBe(base + path);
    expect(new URL('../assets/chart.svg', preview).href).toBe(
      'https://workspace-endpoint.openagents.org/v1/project-preview/test-ticket/assets/chart.svg',
    );
  });

  it.each([
    'https://workspace-preview.openagents.org',
    'https://internal.example/api',
    'http://localhost:8000',
    'https://172.25.0.30:8443',
  ])('preserves the api base %s', base => {
    expect(getProjectPreviewUrl(path, base)).toBe(base + path);
  });
});
