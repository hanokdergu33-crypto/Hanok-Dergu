import { Eye, EyeOff, Undo2 } from 'lucide-react';
import type { AppTab } from '../types';

interface TopBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  privacyMode: boolean;
  onTogglePrivacy: () => void;
  undoCount: number;
  onUndo: () => void;
  participantCount: number;
  pickedCount: number;
  isDrawStarted: boolean;
}

export function TopBar({
  activeTab,
  onTabChange,
  privacyMode,
  onTogglePrivacy,
  undoCount,
  onUndo,
  participantCount,
  pickedCount,
  isDrawStarted,
}: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-40 border-b border-[#E2DCCE] bg-[#F7F4EC]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onTabChange(isDrawStarted ? 'live' : 'setup')}
          className="shrink-0 whitespace-nowrap text-base font-bold tracking-tight text-[#0F3D2E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] sm:text-lg"
        >
          የገና ስጦታ እጣ ማውጫ
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="ዋና ማውጫ"
          className="hidden items-center gap-6 md:flex"
        >
          <button
            type="button"
            onClick={() => onTabChange('setup')}
            className={`relative whitespace-nowrap py-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] ${
              activeTab === 'setup'
                ? 'text-[#0F3D2E]'
                : 'text-[#52615B] hover:text-[#0F3D2E]'
            }`}
          >
            ዝግጅት ({participantCount})
            {activeTab === 'setup' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#C99E3A]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('live')}
            className={`relative whitespace-nowrap py-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] ${
              activeTab === 'live'
                ? 'text-[#0F3D2E]'
                : 'text-[#52615B] hover:text-[#0F3D2E]'
            }`}
          >
            ቀጥታ እጣ {isDrawStarted ? `(${pickedCount}/${participantCount})` : ''}
            {activeTab === 'live' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#C99E3A]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('results')}
            className={`relative whitespace-nowrap py-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] ${
              activeTab === 'results'
                ? 'text-[#0F3D2E]'
                : 'text-[#52615B] hover:text-[#0F3D2E]'
            }`}
          >
            ውጤት እና ማውረጃ
            {activeTab === 'results' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#C99E3A]" />
            )}
          </button>
        </nav>

        {/* Zone 3: Compact Host Actions (Privacy & Undo) */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onUndo}
            disabled={undoCount === 0}
            title="የመጨረሻውን እርምጃ መልስ (Ctrl+Z)"
            aria-label="መልስ (Undo)"
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] sm:px-3 ${
              undoCount > 0
                ? 'border-[#CEC6B3] bg-[#FCFBF7] text-[#1A2420] hover:border-[#0F3D2E]/40 hover:bg-white active:scale-[0.98]'
                : 'cursor-not-allowed border-[#E2DCCE] bg-transparent text-[#6E7D77]/60'
            }`}
          >
            <Undo2 className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">መልስ</span>
            {undoCount > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-[#52615B]">
                ({undoCount})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onTogglePrivacy}
            aria-pressed={privacyMode}
            title={privacyMode ? 'የግላዊነት ሁነታ በርቷል — ለማጥፋት ይጫኑ' : 'ስልክና ስሞችን ለመደበቅ የግላዊነት ሁነታ ያብሩ'}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F3D2E] sm:px-3 ${
              privacyMode
                ? 'border-[#0F3D2E] bg-[#0F3D2E] text-[#FCFBF7] hover:bg-[#0B2F23]'
                : 'border-[#CEC6B3] bg-[#FCFBF7] text-[#1A2420] hover:border-[#0F3D2E]/40 hover:bg-white'
            }`}
          >
            {privacyMode ? (
              <EyeOff className="h-4 w-4 shrink-0" />
            ) : (
              <Eye className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {privacyMode ? 'ግላዊነት በርቷል' : 'ግላዊነት'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
