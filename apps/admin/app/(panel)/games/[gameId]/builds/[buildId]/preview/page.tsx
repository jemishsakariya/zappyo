import type { Metadata } from 'next';
import type { JSX } from 'react';

import { GameBuildPreviewTab } from '@/features/games';
import { getEnv } from '@/lib/env';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Preview' };

/**
 * `/games/[gameId]/builds/[buildId]/preview`: a build's private preview, inside the game editor. The only
 * page whose security policy may frame the game hosts (proxy.ts); reach it with a full page load.
 */
export default async function GameBuildPreviewPage({
  params,
}: {
  params: Promise<{ gameId: string; buildId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('games.preview');
  const { buildId } = await params;
  const env = getEnv();
  return (
    <GameBuildPreviewTab
      buildId={buildId}
      hosting={{
        gameDomain: env.gameDomain,
        protocol: env.gameDomainProtocol,
        siteOrigin: env.adminOrigin,
      }}
    />
  );
}
