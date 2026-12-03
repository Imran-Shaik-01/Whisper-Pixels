import * as React from "react";
import { Toaster } from "sonner";
import { AppShell } from "./components/layout/AppShell";
import {
  DashboardPage,
  type AppPageId,
  type LandingSlideIndex,
  type WorkspaceTabId,
} from "./components/pages/DashboardPage";
import { EncryptDecryptPage } from "./components/pages/EncryptDecryptPage";
import { InceptionPage } from "./components/pages/InceptionPage";

const VALID_PAGES: readonly AppPageId[] = ["landing", "workspace"];
const VALID_TABS: readonly WorkspaceTabId[] = ["hide", "reveal", "inception"];

function readPersistedState(): { page: AppPageId; tab: WorkspaceTabId } {
  try {
    const hash = window.location.hash.replace(/^#/, "");
    const params = new URLSearchParams(hash);
    const hashPage = params.get("page") as AppPageId | null;
    const hashTab = params.get("tab") as WorkspaceTabId | null;

    const savedPage =
      hashPage && VALID_PAGES.includes(hashPage)
        ? hashPage
        : (window.sessionStorage.getItem("wp_page") as AppPageId | null);
    const savedTab =
      hashTab && VALID_TABS.includes(hashTab)
        ? hashTab
        : (window.sessionStorage.getItem("wp_tab") as WorkspaceTabId | null);

    return {
      page: savedPage && VALID_PAGES.includes(savedPage) ? savedPage : "landing",
      tab: savedTab && VALID_TABS.includes(savedTab) ? savedTab : "hide",
    };
  } catch {
    return { page: "landing", tab: "hide" };
  }
}

export function App() {
  const initial = React.useMemo(() => readPersistedState(), []);
  const [page, setPage] = React.useState<AppPageId>(initial.page);
  const [workspaceTab, setWorkspaceTab] = React.useState<WorkspaceTabId>(initial.tab);
  const [landingSlide, setLandingSlide] = React.useState<LandingSlideIndex>(0);
  const [landingIntroActive, setLandingIntroActive] = React.useState(initial.page === "landing");

  React.useEffect(() => {
    try {
      window.sessionStorage.setItem("wp_page", page);
      window.sessionStorage.setItem("wp_tab", workspaceTab);
      const nextHash = `#page=${page}&tab=${workspaceTab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    } catch {
      // Ignore storage or history restrictions
    }
  }, [page, workspaceTab]);

  const handleGetStarted = () => {
    setPage("workspace");
    setWorkspaceTab("hide");
  };

  return (
    <AppShell
      activePage={page}
      activeTab={workspaceTab}
      landingSlide={landingSlide}
      landingIntroActive={landingIntroActive}
      onSelectPage={setPage}
      onSelectTab={(tab) => {
        setPage("workspace");
        setWorkspaceTab(tab);
      }}
      onGetStarted={handleGetStarted}
      onSelectLandingSlide={setLandingSlide}
    >
      <Toaster richColors position="bottom-right" />

      {page === "landing" && (
        <DashboardPage
          onGetStarted={handleGetStarted}
          activeSlide={landingSlide}
          onSlideChange={setLandingSlide}
          onIntroChange={setLandingIntroActive}
        />
      )}

      {page === "workspace" && (
        <div className="w-full">
          {(workspaceTab === "hide" || workspaceTab === "reveal") && (
            <EncryptDecryptPage activeTab={workspaceTab} />
          )}
          {workspaceTab === "inception" && <InceptionPage />}
        </div>
      )}
    </AppShell>
  );
}

export default App;
