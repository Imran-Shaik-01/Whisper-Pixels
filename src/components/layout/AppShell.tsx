import { MotionConfig } from "motion/react";
import type { AppPageId, LandingSlideIndex, WorkspaceTabId } from "../pages/DashboardPage";
import { cn } from "../../lib/utils";

export interface AppShellProps {
  activePage: AppPageId;
  activeTab: WorkspaceTabId;
  landingSlide?: LandingSlideIndex;
  landingIntroActive?: boolean;
  onSelectPage: (page: AppPageId) => void;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onGetStarted: () => void;
  onSelectLandingSlide?: (slide: LandingSlideIndex) => void;
  children: React.ReactNode;
}

const WORKSPACE_TABS: readonly { id: WorkspaceTabId; label: string }[] = [
  { id: "hide", label: "Hide Message" },
  { id: "reveal", label: "Reveal Message" },
  { id: "inception", label: "Inception Lab" },
];

export function AppShell({
  activePage,
  activeTab,
  landingSlide = 0,
  landingIntroActive = false,
  onSelectPage,
  onSelectTab,
  onGetStarted,
  onSelectLandingSlide,
  children,
}: AppShellProps) {
  const hideHeader = activePage === "landing" && landingIntroActive;
  const showHeaderGetStarted = activePage === "landing" && landingSlide > 0;
  const isAboutActive = activePage === "landing" && landingSlide === 1;
  const isWorkspaceActive = activePage === "landing" && landingSlide === 2;
  const isVisualizerActive = activePage === "landing" && landingSlide === 3;

  const handleLandingSectionClick = (slide: LandingSlideIndex) => {
    onSelectPage("landing");
    onSelectLandingSlide?.(slide);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        {!hideHeader && (
        <header
          className={cn(
            "z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] backdrop-blur-md",
            activePage === "landing" ? "fixed inset-x-0 top-0" : "sticky top-0",
          )}
        >
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => {
                onSelectPage("landing");
                onSelectLandingSlide?.(0);
              }}
              className="flex items-center gap-2.5 text-sm font-medium tracking-tight text-[var(--text-primary)] cursor-pointer"
            >
              <svg
  viewBox="0 0 24 24"
  fill="none"
  aria-hidden="true"
  className="h-6 w-6 shrink-0 text-white"
>
  <rect
    x="2.5"
    y="2.5"
    width="19"
    height="19"
    rx="4.5"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeOpacity="0.28"
  />
  <rect x="6" y="6" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.4" />
  <rect x="10.75" y="6" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.8" />
  <rect x="15.5" y="6" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.4" />
  <rect x="6" y="10.75" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.8" />
  <rect x="15.5" y="10.75" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.8" />
  <rect x="6" y="15.5" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.4" />
  <rect x="10.75" y="15.5" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.8" />
  <rect x="15.5" y="15.5" width="2.5" height="2.5" rx="0.6" fill="currentColor" fillOpacity="0.4" />
  <rect x="10.25" y="10.25" width="3.5" height="3.5" rx="0.9" fill="currentColor" />
</svg>
              <span>Whisper Pixels</span>
            </button>

            {activePage === "landing" ? (
              <nav
                aria-label="Primary navigation"
                className="ml-auto flex items-center gap-5 text-xs text-[var(--text-secondary)]"
              >
                <button
                  type="button"
                  aria-current={isAboutActive ? "page" : undefined}
                  onClick={() => handleLandingSectionClick(1)}
                  className={cn(
                    "transition-colors cursor-pointer",
                    isAboutActive
                      ? "rounded-full bg-white/12 px-3 py-1 font-medium text-white"
                      : "hover:text-[var(--text-primary)]",
                  )}
                >
                  About
                </button>
                <button
                  type="button"
                  aria-current={isWorkspaceActive ? "page" : undefined}
                  onClick={() => handleLandingSectionClick(2)}
                  className={cn(
                    "transition-colors cursor-pointer",
                    isWorkspaceActive
                      ? "rounded-full bg-white/12 px-3 py-1 font-medium text-white"
                      : "hover:text-[var(--text-primary)]",
                  )}
                >
                  Workspace
                </button>
                <button
                  type="button"
                  aria-current={isVisualizerActive ? "page" : undefined}
                  onClick={() => handleLandingSectionClick(3)}
                  className={cn(
                    "transition-colors cursor-pointer",
                    isVisualizerActive
                      ? "rounded-full bg-white/12 px-3 py-1 font-medium text-white"
                      : "hover:text-[var(--text-primary)]",
                  )}
                >
                  Visualizer
                </button>
                {showHeaderGetStarted && (
                  <button
                    type="button"
                    onClick={onGetStarted}
                    className="inline-flex h-8 items-center justify-center rounded-full bg-white px-4 text-xs font-medium text-black transition-colors hover:bg-zinc-200 cursor-pointer"
                  >
                    Get Started
                  </button>
                )}
              </nav>
            ) : (
              <nav
                aria-label="Workspace navigation"
                className="ml-auto flex items-center gap-2 sm:gap-5 text-xs"
              >
                {WORKSPACE_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => onSelectTab(tab.id)}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 transition-colors cursor-pointer",
                        isActive
                          ? "bg-white text-black font-medium"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        </header>
        )}

        <main className="flex-1 flex flex-col">{children}</main>
      </div>
    </MotionConfig>
  );
}
