'use client';

import { Cloud, Server } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useT } from '@/lib/i18n';

/**
 * The cloud tab is hidden in this self-hosted build: there are no hosted
 * providers to choose from, and the marketplace below it led nowhere.
 * Flip this to true to bring the tab (and its view) back.
 */
export const CLOUD_TAB_ENABLED = false;

/** Devices or cloud agents. The view below renders the chosen tab's content. */
export function ConnectionTabs({ activeTab, onSelect }: {
  activeTab: 'node' | 'cloud';
  onSelect: (tab: 'node' | 'cloud') => void;
}) {
  const t = useT();
  return (
    <div className="shrink-0 px-6 pt-4 pb-2">
      <Tabs value={CLOUD_TAB_ENABLED ? activeTab : 'node'} onValueChange={(value) => onSelect(value as 'node' | 'cloud')} className="mx-auto w-full max-w-2xl">
        <TabsList aria-label={t('connect.title')} className="w-full">
          <TabsTrigger value="node"><Server />{t('connect.tabNode')}</TabsTrigger>
          {CLOUD_TAB_ENABLED && <TabsTrigger value="cloud"><Cloud />{t('connect.tabCloud')}</TabsTrigger>}
        </TabsList>
      </Tabs>
    </div>
  );
}
