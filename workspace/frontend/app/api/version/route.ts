import { readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * The build id of the frontend image answering this request.
 *
 * `next build` writes `.next/BUILD_ID`, and the container runs `next start`
 * from the app root, so the file is always there for a self-hosted or preview
 * deployment and never changes until the image does. A deployment that would
 * rather show a release name can set WORKSPACE_BUILD_ID instead.
 *
 * Unreadable (an unfamiliar deployment layout) is answered as an empty build:
 * the page treats that as "cannot tell" and stays quiet.
 */
async function serverBuild(): Promise<string> {
  if (process.env.WORKSPACE_BUILD_ID) return process.env.WORKSPACE_BUILD_ID;
  try {
    return (await readFile(path.join(process.cwd(), '.next', 'BUILD_ID'), 'utf8')).trim();
  } catch {
    return '';
  }
}

// Always ask the running server, never a response prerendered by an earlier build.
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(
    { build: await serverBuild() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
