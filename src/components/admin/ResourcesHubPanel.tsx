import React, { useEffect, useState } from 'react';
import { HandHeart, Library } from 'lucide-react';
import { OfflineGuidesLibraryPanel } from '../shared/OfflineGuidesLibraryModal';
import { VolunteerSurveyPanel } from '../shared/VolunteerSurveyButton';

export type ResourcesSubTab = 'guides' | 'benevoles';

export interface ResourcesHubPanelProps {
  activeEventId?: string;
  initialSubTab?: ResourcesSubTab;
}

const SUB_TABS: { id: ResourcesSubTab; label: string; icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }> }[] = [
  { id: 'guides', label: 'Guides hors-ligne', icon: Library },
  { id: 'benevoles', label: 'Fiche bénévole', icon: HandHeart }
];

/** Pôle inline « Ressources » (Bibliothèque de guides hors-ligne & Fiche bénévole). */
export default function ResourcesHubPanel({
  activeEventId,
  initialSubTab
}: ResourcesHubPanelProps) {
  const [subTab, setSubTab] = useState<ResourcesSubTab>(initialSubTab ?? 'guides');

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = SUB_TABS.findIndex((t) => t.id === subTab);
    if (idx === -1) return;
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % SUB_TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + SUB_TABS.length) % SUB_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SUB_TABS.length - 1;
    else return;
    e.preventDefault();
    const target = SUB_TABS[next].id;
    setSubTab(target);
    document.getElementById(`res-subtab-${target}`)?.focus();
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Sections Ressources"
        onKeyDown={handleTabKeyDown}
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-app-surface-subtle border border-app-card-border"
      >
        {SUB_TABS.map((tab) => {
          const isActive = subTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              id={`res-subtab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`res-subpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setSubTab(tab.id)}
              className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-semibold text-balance transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                isActive
                  ? 'bg-primary text-secondary font-bold shadow-xs'
                  : 'text-app-text-muted hover:text-app-text'
              }`}
            >
              <Icon size={14} aria-hidden="true" className="shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'guides' && (
        <div
          id="res-subpanel-guides"
          role="tabpanel"
          aria-labelledby="res-subtab-guides"
        >
          <OfflineGuidesLibraryPanel />
        </div>
      )}

      {subTab === 'benevoles' && (
        <div
          id="res-subpanel-benevoles"
          role="tabpanel"
          aria-labelledby="res-subtab-benevoles"
        >
          <VolunteerSurveyPanel eventId={activeEventId} />
        </div>
      )}
    </div>
  );
}
