import React from 'react';
import {
  Accessibility,
  Bug,
  Gamepad2,
  HelpCircle,
  Sliders,
  Sparkles,
  Volume2,
} from 'lucide-react';

export type PauseMenuTab =
  | 'game'
  | 'graphics'
  | 'audio'
  | 'controls'
  | 'access'
  | 'help'
  | 'debug';

interface TabBarProps {
  activeTab: PauseMenuTab;
  debugEnabled: boolean;
  onSelectTab: (tab: PauseMenuTab) => void;
}

const BASE_TABS: ReadonlyArray<{
  id: Exclude<PauseMenuTab, 'debug'>;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'game', label: 'Jogo', Icon: Sparkles },
  { id: 'graphics', label: 'Gráficos', Icon: Sliders },
  { id: 'audio', label: 'Som', Icon: Volume2 },
  { id: 'controls', label: 'Controles', Icon: Gamepad2 },
  { id: 'access', label: 'Acessib.', Icon: Accessibility },
  { id: 'help', label: 'Ajuda', Icon: HelpCircle },
];

export const TabBar: React.FC<TabBarProps> = ({
  activeTab,
  debugEnabled,
  onSelectTab,
}) => {
  const tabs: Array<{
    id: PauseMenuTab;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = debugEnabled
    ? [...BASE_TABS, { id: 'debug', label: 'Debug', Icon: Bug }]
    : [...BASE_TABS];

  return (
    <nav
      aria-label="Abas do menu de pausa"
      className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible shrink-0 pb-1 lg:pb-0 lg:w-44 lg:border-r lg:border-[var(--hud-border-subtle)] lg:pr-3"
    >
      {tabs.map(({ id, label, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            aria-current={active ? 'page' : undefined}
            className={`hud-btn px-3 text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer lg:w-full lg:justify-start ${
              active
                ? id === 'debug'
                  ? 'hud-btn-active-amber'
                  : 'hud-btn-active-cyan'
                : 'text-slate-300'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="hud-label text-[11px] font-semibold">{label}</span>
          </button>
        );
      })}
    </nav>
  );
};
