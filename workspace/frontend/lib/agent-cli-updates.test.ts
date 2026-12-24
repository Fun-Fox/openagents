import { expect, it } from 'vitest';
import type { AgentCatalogEntry, WorkspaceNode } from '@/lib/types';
import { cliPackages, npmPackageOf, outdatedClis, parseCliVersion } from './agent-cli-updates';

const catalog = [
  { name: 'claude', label: 'Claude Code CLI', install_command: 'npm install -g @anthropic-ai/claude-code' },
  { name: 'codex', label: 'Codex CLI', install_command: 'npm install -g @openai/codex@0.132.0' },
  { name: 'amp', label: 'Amp', install_command: 'curl -fsSL https://ampcode.com/install.sh | bash' },
] as unknown as AgentCatalogEntry[];

function node(runtimes: Partial<WorkspaceNode['runtimes'][number]>[]): WorkspaceNode {
  return { nodeId: 'n1', runtimes } as unknown as WorkspaceNode;
}

it('reads the npm package out of a catalog install command', () => {
  expect(npmPackageOf('npm install -g @anthropic-ai/claude-code')).toBe('@anthropic-ai/claude-code');
  expect(npmPackageOf('npm i -g opencode-ai')).toBe('opencode-ai');
  // A pinned release still names the package, not the version.
  expect(npmPackageOf('npm install -g @openai/codex@0.132.0')).toBe('@openai/codex');
  // Installs that are not npm cannot be checked against the registry.
  expect(npmPackageOf('curl -fsSL https://ampcode.com/install.sh | bash')).toBeNull();
  expect(npmPackageOf(null)).toBeNull();
});

it('reads a version out of whatever the CLI prints', () => {
  expect(parseCliVersion('2.1.301')).toBe('2.1.301');
  expect(parseCliVersion('claude 1.0.86 (build)')).toBe('1.0.86');
  expect(parseCliVersion('v0.132')).toBe('0.132');
  expect(parseCliVersion(null)).toBeNull();
});

it('lists only installed CLIs that are behind npm, with the upgrade command', () => {
  const device = node([
    { type: 'claude', installed: true, ready: true, version: '2.1.301' },
    { type: 'codex', installed: true, ready: true, version: '0.132.0' },
    { type: 'amp', installed: true, ready: true, version: '1.0.0' },
    { type: 'gemini', installed: false, ready: false, version: '0.9.0' },
  ]);
  const updates = outdatedClis(device, catalog, {
    '@anthropic-ai/claude-code': '2.1.357',
    '@openai/codex': '0.132.0',
  });
  expect(updates).toEqual([{
    type: 'claude', label: 'Claude Code CLI', current: '2.1.301', latest: '2.1.357',
    command: 'npm install -g @anthropic-ai/claude-code@latest',
  }]);
});

it('asks npm only about packages some device actually runs', () => {
  const devices = [node([
    { type: 'claude', installed: true, ready: true, version: '2.1.301' },
    { type: 'amp', installed: true, ready: true, version: '1.0.0' },
  ])];
  expect(cliPackages(devices, catalog)).toEqual(['@anthropic-ai/claude-code']);
});
