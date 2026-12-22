import { openNewTask } from "./components/quickadd/openQuickAdd.js";
import { tagsTitle } from "./context/tagPilot.js";
import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useApp, AppProvider } from "./context/AppContext.jsx";
import Icon from "./components/Icon.jsx";
import { ToastProvider, useToast } from "./components/Toast.jsx";
import { ConfirmProvider } from "./components/Confirm.jsx";
import ErrorBoundary, { PageErrorBoundary } from "./components/ErrorBoundary.jsx";
import AuthGate from "./components/AuthGate.jsx";
import BootScreen from "./boot/BootScreen.jsx";
import { useForegroundRefresh } from "./hooks/useForegroundRefresh.js";
import UnsavedTasksBar from "./components/UnsavedTasksBar.jsx";
import AppUpdatePrompt from "./boot/AppUpdatePrompt.jsx";
import { shouldShowWizard } from "./onboarding/onboarding.js";
import { WifiOff } from "lucide-react";
import { useOnline } from "./boot/useOnline.js";
import { applyDocumentMetadata } from "./appMeta.js";
import { useEdgeSwipe } from "./hooks/useEdgeSwipe.js";
import "./styles/atlas-shell.css";
import { navPilot } from "./shell/navPilot.js";
import ShellSidebar from "./shell/Sidebar.jsx";
import ShellTopBar from "./shell/TopBar.jsx";
import ShellMobileTop from "./shell/MobileTop.jsx";
import ShellMobileDock from "./shell/MobileDock.jsx";
import { useShellNavigate } from "./shell/useShellNavigate.js";
import { NAV_SECONDARY, NAV_SECTIONS, goTarget } from "./navigation/model.js";
import "./shell/shell.css";
import PageLoading from "./components/states/PageLoading.jsx";

const PRIMARY_PAGES = ["dashboard", "quick-todos", "tasks", "projects"];

const DashboardPage = lazy(() => import("./pages/DashboardPage.jsx"));
const TasksPage = lazy(() => import("./pages/TasksPage.jsx"));
const NotesPage = lazy(() => import("./pages/NotesPage.jsx"));
const ProjectsPage = lazy(() => import("./pages/ProjectsPage.jsx"));
const ProjectDetailPage = lazy(() => import("./pages/ProjectsPage.jsx").then((m) => ({ default: m.ProjectDetailPage })));
const TimelinePage = lazy(() => import("./pages/TimelinePage.jsx"));
const TagsPage = lazy(() => import("./pages/TagsPage.jsx"));
const WorkspaceSettingsPage = lazy(() => import("./pages/WorkspaceSettingsPage.jsx"));
const QuickTodosPage = lazy(() => import("./pages/QuickTodosPage.jsx"));
const AdminPage = lazy(() => import("./pages/AdminPage.jsx"));
const AdminUsersPage = lazy(() => import("./pages/AdminUsersPage.jsx"));
const OnboardingWizard = lazy(() => import("./components/OnboardingWizard.jsx"));
const WeeklyCleanup = lazy(() => import("./components/WeeklyCleanup.jsx"));
const AIInboxTriage = lazy(() => import("./components/AIInboxTriage.jsx"));
// Zřídka viděné nebo až po startu potřebné části se stahují mimo hlavní balíček.
const loadTaskDrawer = () => import("./components/TaskDrawer.jsx");
const TaskDrawer = lazy(loadTaskDrawer);
const loadSearch = () => import("./shell/SearchPalette.jsx");
const SearchPalette = lazy(loadSearch);
const CommandPalette = lazy(() => import("./components/CommandPalette.jsx"));
const ShortcutHelper = lazy(() => import("./components/ShortcutHelper.jsx"));
const WhatsNew = lazy(() => import("./boot/WhatsNew.jsx"));
const MobileNav = lazy(() => import("./layout/MobileNav.jsx"));
const AtlasSidebar = lazy(() => import("./layout/atlas/AtlasSidebar.jsx"));
const AtlasTopBar = lazy(() => import("./layout/atlas/AtlasTopBar.jsx"));
const NotificationsPage = lazy(() => import("./shell/NotificationsPage.jsx"));

// Offline lišta (etapa 7): říká, z kdy jsou zobrazená data, a neslibuje uložení.
// Bez načtených dat ji nahrazuje startovací obrazovka (stav „Jsi offline“).
function OfflineBanner({ visible }) {
  const online = useOnline();
  const { dataLoadedAt } = useApp();
  if (online || !visible) return null;
  const at = dataLoadedAt ? new Date(dataLoadedAt) : null;
  const clock = at?.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
  const time = at && (at.toDateString() === new Date().toDateString() ? clock : `${at.toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" })} ${clock}`);
  return (
    <div role="status" className="offline-banner">
      <WifiOff size={16} strokeWidth={1.75} aria-hidden="true" />
      <span><b>Bez připojení</b>{time ? ` · data z ${time}` : ""} · změny teď nejde uložit</span>
    </div>
  );
}

function AppErrorReporter() {
  const { errorQueue, clearErrors } = useApp();
  const toast = useToast();

  useEffect(() => {
    if (!errorQueue.length) return;
    errorQueue.forEach((msg) => toast(msg, "error"));
    clearErrors();
  }, [errorQueue, toast, clearErrors]);

  return null;
}


function MobileFAB() {
  const { page, setPage } = useApp();
  const [fabHint, setFabHint] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("mt:fab-hint-shown")) return;
    const timer = setTimeout(() => {
      setFabHint(true);
      sessionStorage.setItem("mt:fab-hint-shown", "1");
      setTimeout(() => setFabHint(false), 2400);
    }, 2000);
    return () => clearTimeout(timer);
  }, []);

  const openTaskModal = () => openNewTask(setPage, page);

  return (
    <button className={`fab${fabHint ? " fab-hint" : ""}`} onClick={openTaskModal} aria-label="Nový úkol">
      <Icon name="plus" size={28} color="currentColor" strokeWidth={2.5} />
    </button>
  );
}

function PageTransition({ pageKey, children }) {
  return (
    <div key={pageKey} className="page-enter" style={{ height: "100%" }}>
      {children}
    </div>
  );
}

function PageLoader() {
  return (
    <PageLoading />
  );
}

const PTR_THRESHOLD = 220;
const PTR_MAX = 270;
const PTR_INDICATOR_MIN = 80;

function getScrollTop() {
  return document.querySelector("main")?.scrollTop ?? document.scrollingElement?.scrollTop ?? window.scrollY ?? 0;
}

function usePullToRefresh(enabled, onRefresh) {
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef(null);
  const pullingRef = useRef(false);
  const pullYRef = useRef(0);
  const refreshingRef = useRef(false);
  const canPullRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled) return;

    const reset = () => {
      startYRef.current = null;
      pullingRef.current = false;
      pullYRef.current = 0;
      canPullRef.current = false;
      setPullY(0);
    };

    const onTouchStart = (e) => {
      canPullRef.current = getScrollTop() <= 0;
      pullingRef.current = false;
      pullYRef.current = 0;
      if (!canPullRef.current) { startYRef.current = null; return; }
      // Only allow PTR when touch starts in the top 130px of the viewport
      if (e.touches[0].clientY > 130) { canPullRef.current = false; startYRef.current = null; return; }
      startYRef.current = e.touches[0].clientY;
    };

    const onTouchMove = (e) => {
      if (!canPullRef.current || startYRef.current == null) return;

      // If the page scrolled down during the gesture, cancel pull-to-refresh
      if (getScrollTop() > 0) { reset(); return; }

      const dy = e.touches[0].clientY - startYRef.current;
      if (dy <= 0) { reset(); return; }

      pullingRef.current = true;
      const clamped = Math.min(dy, PTR_MAX);
      pullYRef.current = clamped;
      // Show indicator only after PTR_INDICATOR_MIN to avoid triggering on short scrolls
      setPullY(clamped > PTR_INDICATOR_MIN ? clamped : 0);
    };

    const onTouchEnd = () => {
      if (!canPullRef.current || !pullingRef.current) { reset(); return; }
      if (pullYRef.current >= PTR_THRESHOLD && !refreshingRef.current) {
        navigator.vibrate?.([15, 20]);
        refreshingRef.current = true;
        setRefreshing(true);
        setPullY(PTR_THRESHOLD * 0.5);
        pullYRef.current = PTR_THRESHOLD * 0.5;
        Promise.resolve(onRefreshRef.current?.()).finally(() => {
          refreshingRef.current = false;
          setRefreshing(false);
          setPullY(0);
          pullYRef.current = 0;
        });
      } else {
        setPullY(0);
        pullYRef.current = 0;
      }
      startYRef.current = null;
      pullingRef.current = false;
      canPullRef.current = false;
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd);
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, [enabled]);

  return { pullY, refreshing };
}

function AppShell() {
  const { dk, setDk, isMobile, page, setPage, taskDetail, cmdOpen, setCmdOpen, isSystemAdmin, systemAdminKnown, loaded, loadError, activeWorkspaceId, logout, onboarding, tasks, setTaskDetail, refetchAll, refreshSilently, popUndo, userId, canEditContent } = useApp();

  const handleSwipeLeft = useCallback(() => {
    if (!isMobile) return;
    const idx = PRIMARY_PAGES.indexOf(page);
    if (idx === -1 || idx === PRIMARY_PAGES.length - 1) return;
    navigator.vibrate?.([10]);
    setPage(PRIMARY_PAGES[idx + 1]);
  }, [isMobile, page, setPage]);

  const handleSwipeRight = useCallback(() => {
    if (!isMobile) return;
    const idx = PRIMARY_PAGES.indexOf(page);
    if (idx === -1 || idx === 0) return;
    navigator.vibrate?.([10]);
    setPage(PRIMARY_PAGES[idx - 1]);
  }, [isMobile, page, setPage]);

  const edgeSwipeHandlers = useEdgeSwipe({
    onSwipeLeft: isMobile ? handleSwipeLeft : undefined,
    onSwipeRight: isMobile ? handleSwipeRight : undefined,
  });

  const [collapsed, setCollapsed] = useState(false);
  const [workspaceScrolled, setWorkspaceScrolled] = useState(false);
  const handleWorkspaceScroll = useCallback((e) => {
    const scrolled = e.currentTarget.scrollTop > 8;
    setWorkspaceScrolled((prev) => (prev === scrolled ? prev : scrolled));
  }, []);
  const shellNavigate = useShellNavigate();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [weeklyCleanupOpen, setWeeklyCleanupOpen] = useState(false);
  const [aiTriageOpen, setAiTriageOpen] = useState(false);
  // Vstup do aplikace (etapa 7): bez umělé minimální doby. Startovací obrazovka
  // zmizí, jakmile je prostor načtený; při chybě nebo offline bez dat zůstane
  // a nabídne nový pokus místo prázdného prostoru.
  const bootPhase = !userId ? "auth" : loaded ? "done" : "data";
  const bootReady = bootPhase === "done" && Boolean(activeWorkspaceId);
  const [splashDone, setSplashDone] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);
  if (bootReady && !splashDone) setSplashDone(true);
  const retryBoot = useCallback(() => { setBootAttempt((n) => n + 1); refetchAll(); }, [refetchAll]);

  useEffect(() => {
    if (!isMobile) return;
    const setAppHeight = () => {
      const h = window.visualViewport?.height || window.innerHeight;
      document.documentElement.style.setProperty("--app-height", `${h}px`);
    };
    setAppHeight();
    window.addEventListener("resize", setAppHeight);
    window.visualViewport?.addEventListener("resize", setAppHeight);
    window.visualViewport?.addEventListener("scroll", setAppHeight);
    return () => {
      window.removeEventListener("resize", setAppHeight);
      window.visualViewport?.removeEventListener("resize", setAppHeight);
      window.visualViewport?.removeEventListener("scroll", setAppHeight);
    };
  }, [isMobile]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const isStandalone = window.navigator.standalone || window.matchMedia("(display-mode: standalone)").matches;
      if (isStandalone) {
        document.documentElement.classList.add("pwa-standalone");
      }
      // Migrate any stale cached 'Gemini 1.5 Flash' to 'Gemini 3.5 Flash' in localStorage
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith("mt3:chat-model:") || key.startsWith("mt:chat-model:"))) {
            if (localStorage.getItem(key) === "Gemini 1.5 Flash") {
              localStorage.setItem(key, "Gemini 3.5 Flash");
            }
          }
        }
      } catch (e) {
        console.warn("Failed to migrate chat model localStorage:", e);
      }
    }
  }, []);


  // Bez načteného prostoru (nepovedený start) se po připojení spustí plné načtení.
  // Detail úkolu a hledání se připraví hned po startu, aby se otevíraly bez čekání.
  useEffect(() => {
    if (!splashDone) return undefined;
    const timer = setTimeout(() => { loadTaskDrawer().catch(() => {}); loadSearch().catch(() => {}); }, 300);
    return () => clearTimeout(timer);
  }, [splashDone]);
  useForegroundRefresh(loaded, activeWorkspaceId ? refreshSilently : refetchAll);

  const { pullY, refreshing } = usePullToRefresh(isMobile && loaded, refetchAll);
  const gPressedRef = useRef(false);
  const gTimerRef = useRef(null);
  const [gHint, setGHint] = useState(false);
  const hideMobileFab = page === "workspace-settings" || page === "user-profile" || page === "admin";

  useEffect(() => {
    const handler = () => setShortcutsOpen(true);
    window.addEventListener("openShortcuts", handler);
    return () => window.removeEventListener("openShortcuts", handler);
  }, []);

  useEffect(() => {
    const handler = () => setWeeklyCleanupOpen(true);
    window.addEventListener("openWeeklyCleanup", handler);
    return () => window.removeEventListener("openWeeklyCleanup", handler);
  }, []);

  useEffect(() => {
    const handler = () => setAiTriageOpen(true);
    window.addEventListener("openAiTriage", handler);
    return () => window.removeEventListener("openAiTriage", handler);
  }, []);

  useEffect(() => {
    applyDocumentMetadata(page);
    const scrollEl = document.querySelector(window.innerWidth < 768 ? "main" : ".main");
    if (scrollEl) {
      scrollEl.scrollTop = 0;
    }
    setWorkspaceScrolled(false);
  }, [page]);

  useEffect(() => {
    // Barva systémové lišty podle motivu aplikace (Connected App Shell: #060A09 tmavý, #EBF0ED světlý).
    // V index.html jsou dvě meta podle systému; motiv aplikace může být jiný, proto nastavíme obě.
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.content = dk ? '#060A09' : '#EBF0ED';
    });
  }, [dk]);

  useEffect(() => {
    if (!loaded) return;
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get("task");
    if (!taskId) return;
    if (tasks.some((t) => t.id === taskId)) setTaskDetail(taskId);
    params.delete("task");
    const q = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (q ? `?${q}` : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  useEffect(() => {
    // Přesměrovat až po doběhnutí ověření, jinak by správce při přímém otevření skončil na přehledu.
    if ((page === "admin" || page === "admin-users") && systemAdminKnown && !isSystemAdmin) {
      setPage("dashboard");
    }
    // Stránky nového obalu bez pilota nemají co ukázat.
    if (!navPilot && (page === "notifications" || page === "team")) setPage("dashboard");
  }, [page, isSystemAdmin, systemAdminKnown, setPage]);

  useEffect(() => {
    const handler = (e) => {
      const tag = e.target.tagName;
      const editable = e.target.isContentEditable;

      // ⌘K / Ctrl+K otevře nebo zavře hledání odkudkoli (i z pole); „/“ mimo psaní.
      if (navPilot && (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (navPilot && e.key === "/" && !e.shiftKey && !e.metaKey && !e.ctrlKey && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT" && !editable && !cmdOpen) {
        e.preventDefault();
        setCmdOpen(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) {
        if (tag === "INPUT" || tag === "TEXTAREA" || editable) return;
        e.preventDefault();
        popUndo();
        return;
      }

      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || editable) return;

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      // Sekvence g+klávesa má přednost před jednopísmennými zkratkami (jinak g n / g t nefungovaly).
      if (gPressedRef.current) {
        gPressedRef.current = false;
        setGHint(false);
        clearTimeout(gTimerRef.current);
        const pilotTarget = navPilot ? goTarget(e.key) : null;
        if (pilotTarget) {
          e.preventDefault();
          if (pilotTarget !== "admin" || isSystemAdmin) setPage(pilotTarget);
          return;
        }
        switch (e.key) {
          case "h": e.preventDefault(); setPage("dashboard"); break;
          case "t": e.preventDefault(); setPage("tasks"); break;
          case "n": e.preventDefault(); setPage("notes"); break;
          case "p": e.preventDefault(); setPage("timeline"); break;
          case "q": e.preventDefault(); setPage("quick-todos"); break;
          case "j": e.preventDefault(); setPage("projects"); break;
          default: break;
        }
        return;
      }

      if (e.key === "n" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (page !== "tasks" && page !== "quick-todos") {
          setPage("tasks");
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent("focusQuickAdd"));
          }, 120);
        } else {
          window.dispatchEvent(new CustomEvent("focusQuickAdd"));
        }
        return;
      }

      if (e.key === "t" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setPage("tasks");
        return;
      }

      if (e.key === "g" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        gPressedRef.current = true;
        setGHint(true);
        clearTimeout(gTimerRef.current);
        gTimerRef.current = setTimeout(() => {
          gPressedRef.current = false;
          setGHint(false);
        }, 800);
        return;
      }


      if (e.key === "Escape" && shortcutsOpen) {
        e.preventDefault();
        setShortcutsOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => {
      window.removeEventListener("keydown", handler);
      clearTimeout(gTimerRef.current);
    };
  }, [shortcutsOpen, setPage, page, popUndo, isSystemAdmin, cmdOpen, setCmdOpen]);

  return (
    <>
      <style>{`
        :root {
          --safe-area-inset-bottom: env(safe-area-inset-bottom, 0px);

          /* ===== Spodní navigace — jeden poctivý prvek ===== */
          /* Výška řádku se záložkami (schválená, neměnit) */
          --nav-tabs-height: 54px;

          /* Výchozí = Safari / prohlížeč → dokovaná lišta přes celou šířku */
          --nav-side-gap: 0px;                          /* odsazení od bočních krajů */
          --nav-bottom-gap: 0px;                        /* mezera nade dnem obrazovky */
          --nav-inner-safe: max(0px, calc(var(--safe-area-inset-bottom) - 10px)); /* výplň safe-area UVNITŘ lišty */
          --nav-radius: 0px;
          --nav-bg: var(--bg-2);
          --nav-border: 1px solid var(--border);
          --nav-shadow: 0 -4px 20px #0002;
          --nav-system-overdraw: 0px;
          --nav-item-justify: center;
          --nav-item-padding-top: 0px;
          --nav-item-padding-bottom: 0px;

          /* Reálná výška, kterou lišta zabírá ode dna — čte FAB, Toast, bannery */
          --bottom-nav-height: calc(var(--nav-tabs-height) + var(--nav-inner-safe) + var(--nav-bottom-gap) - var(--nav-system-overdraw));

          /* Rezerva obsahu stránky pod lištou (poslední karta v klidu odsazena nad pill) */
          --mobile-main-bottom-padding: calc(var(--bottom-nav-height) + 16px);
        }

        /* PWA — docknutá spodní lišta napojená na iOS chin.
           Zaoblené jsou jen horní rohy, boční hrany sahají až ke kraji. */
        html.pwa-standalone {
          --nav-tabs-height: 52px; /* PWA: víc místa od horní hrany lišty */
          --nav-side-gap: 0px;
          --nav-bottom-gap: 0px;
          --nav-inner-safe: max(18px, calc(var(--safe-area-inset-bottom) - 14px)); /* 2.3.3: lišta o 6 px výš nad čárou Home */
          --nav-radius: 18px 18px 0 0;
          --nav-bg: var(--surface); /* NEPRŮHLEDNÉ → iOS netintuje chin zónu na šedo */
          --nav-border: none;
          --nav-shadow: 0 -6px 22px rgba(0,0,0,0.12), 0 -1px 3px rgba(0,0,0,0.08);
          --nav-system-overdraw: 0px;
          --nav-item-justify: flex-end;
          --nav-item-padding-top: 0px;
          --nav-item-padding-bottom: 2px;
        }
        @media (display-mode: standalone) {
          :root {
            --nav-tabs-height: 52px;
            --nav-side-gap: 0px;
            --nav-bottom-gap: 0px;
            --nav-inner-safe: max(18px, calc(var(--safe-area-inset-bottom) - 14px));
            --nav-radius: 18px 18px 0 0;
            --nav-bg: var(--surface);
            --nav-border: none;
            --nav-shadow: 0 -6px 22px rgba(0,0,0,0.12), 0 -1px 3px rgba(0,0,0,0.08);
            --nav-system-overdraw: 0px;
            --nav-item-justify: flex-end;
            --nav-item-padding-top: 0px;
            --nav-item-padding-bottom: 2px;
          }
          /* 100dvh (ne --app-height) → kontejnery sahají na FYZICKÉ dno obrazovky
             včetně zóny home indicatoru; obsah scrolluje až dolů za pill. */
          html, body, #root {
            height: 100dvh !important;
            min-height: 100dvh !important;
            background: var(--surface) !important;
          }
          .mobile-app-container, .mobile-main-container {
            height: 100dvh !important;
            min-height: 100dvh !important;
            background: var(--bg) !important;
          }
        }
        html.pwa-standalone, html.pwa-standalone body, html.pwa-standalone #root {
          height: 100dvh !important;
          min-height: 100dvh !important;
          /* iOS chin bere barvu z kořenové vrstvy; necháme ji splynout s pillem. */
          background: var(--surface) !important;
        }
        /* Lišta nového obalu: řádek 44 px, pod ním bezpečná oblast (aspoň 16 px).
           Původní PWA nastavení zůstává pro ?nav=0; 100dvh a neprůhledný
           kořen PWA nadále chrání oblast okolo systémového Home Indikátoru. */
        ${navPilot ? `
          @media (max-width: 767px) {
            :root, html.pwa-standalone {
              --nav-tabs-height: 44px;
              --nav-side-gap: 0px;
              --nav-bottom-gap: 0px;
              --nav-inner-safe: max(16px, var(--safe-area-inset-bottom));
              --nav-radius: 0px;
              --nav-item-justify: center;
              --nav-item-padding-top: 0px;
              --nav-item-padding-bottom: 0px;
            }
          }
        ` : ""}
        *{margin:0;padding:0;box-sizing:border-box}
        html,body,#root{width:100%;min-height:100%;margin:0;padding:0}
        html{overscroll-behavior-x:none;overflow-x:hidden}
        body,#root{min-height:100%}
        body{overflow-x:hidden}
        @media(max-width:767px){
          html,body,#root{height:var(--app-height,100svh) !important;min-height:var(--app-height,100svh) !important;overflow:hidden;position:fixed;inset:0;width:100%}
          .overlay { padding: 0 !important; display: block !important; background: var(--bg-2) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
        }
        .mobile-app-container, .mobile-main-container {
          height: var(--app-height, 100svh) !important;
          min-height: var(--app-height, 100svh) !important;
          background: var(--bg); /* stejné pozadí v prohlížeči i v PWA, lišta s ním splývá */
        }
        html.pwa-standalone .mobile-app-container,
        html.pwa-standalone .mobile-main-container {
          height: 100dvh !important;
          min-height: 100dvh !important;
          background: var(--bg) !important;
        }
        input,textarea,select{-webkit-appearance:none;border-radius:0}
        @media(max-width:767px){input,textarea,select{font-size:16px !important}}
        button{cursor:pointer}
        @keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes slideRight{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:translateX(0)}}
        @keyframes slideUp{from{opacity:0;transform:translateY(100%)}to{opacity:1;transform:translateY(0)}}
        @keyframes toastIn{from{opacity:0;transform:translateY(12px) scale(.95)}to{opacity:1;transform:translateY(0) scale(1)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}
        @keyframes pop{0%{transform:scale(.9);opacity:0}100%{transform:scale(1);opacity:1}}
        @keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @keyframes logoIn{0%{opacity:0;transform:scale(0.7) translateY(12px)}100%{opacity:1;transform:scale(1) translateY(0)}}
        @keyframes textIn{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes pageIn{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
        .fi{animation:fadeIn .2s ease-out}
        .sr{animation:slideRight .2s ease-out}
        .su{animation:slideUp .28s cubic-bezier(.32,1,.4,1)}
        .pop{animation:pop .2s ease-out}
        .page-enter{animation:pageIn .18s cubic-bezier(.4,0,.2,1)}
      `}</style>

      <BootScreen key={bootAttempt} visible={!splashDone} phase={bootPhase} loadError={loadError} hasWorkspace={Boolean(activeWorkspaceId)} onRetry={retryBoot} onLogout={logout} />
      {gHint && !isMobile && (
        <div style={{
          position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)",
          zIndex: 9999, background: "var(--bg-2)", border: "1px solid var(--border)",
          borderRadius: 10, padding: "8px 16px", display: "flex", alignItems: "center", gap: 10,
          boxShadow: "var(--shadow-lg)", fontSize: 13, color: "var(--text-2)",
          animation: "fadeIn .15s ease-out",
          pointerEvents: "none",
        }}>
          <kbd style={{ background: "var(--input)", border: "1px solid var(--border)", borderRadius: 5, padding: "1px 7px", fontFamily: "var(--mono)", fontSize: 12, color: "var(--text)" }}>g</kbd>
          <span>pak</span>
          {(navPilot ? [...NAV_SECTIONS, ...NAV_SECONDARY].filter((t) => t.go && (!t.admin || isSystemAdmin)).map((t) => [t.go, t.label]) : [["h","Přehled"],["t","Úkoly"],["q","Rychlý seznam"],["j","Projekty"],["n","Poznámky"],["p","Plán"]]).map(([k, label]) => (
            <span key={k} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <kbd style={{ background: "var(--input)", border: "1px solid var(--border)", borderRadius: 5, padding: "1px 7px", fontFamily: "var(--mono)", fontSize: 12, color: "var(--accent)" }}>{k}</kbd>
              <span style={{ fontSize: 12, color: "var(--text-3)" }}>{label}</span>
            </span>
          ))}
        </div>
      )}
      <OfflineBanner visible={splashDone} />
      {splashDone && <UnsavedTasksBar />}
      <AppErrorReporter />
      {shouldShowWizard({ ready: splashDone, onboarding }) && (
        <Suspense fallback={null}>
          <OnboardingWizard />
        </Suspense>
      )}
      {!isMobile && !navPilot && <button
        className="shortcuts-fab"
        onClick={() => window.dispatchEvent(new CustomEvent("openShortcuts"))}
        title="Klávesové zkratky"
        aria-label="Klávesové zkratky"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 13h.01M12 13h.01M16 13h.01M6 17h4M14 17h4" />
        </svg>
      </button>}

      <div className={isMobile ? "mobile-app-container" : `app app-shell ${navPilot ? "zs-app " : ""}${collapsed ? "collapsed" : ""}`} style={isMobile ? { display: "flex", flexDirection: "column", width: "100%", height: "100%", overflow: "hidden", position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } : undefined}>
        {!isMobile && <div className="shell-ambient" aria-hidden="true" />}
        {!isMobile && <div className="shell-grain" aria-hidden="true" />}
        {!isMobile && (navPilot
          ? <ShellSidebar collapsed={collapsed} setCollapsed={setCollapsed} navigate={shellNavigate} />
          : <Suspense fallback={null}><AtlasSidebar collapsed={collapsed} setCollapsed={setCollapsed} /></Suspense>)}
        <div className={isMobile ? "mobile-main-container" : "main-column"} style={isMobile ? { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden", height: "100%" } : undefined}>
          {!isMobile && (navPilot ? <ShellTopBar navigate={shellNavigate} /> : <Suspense fallback={null}><AtlasTopBar /></Suspense>)}
          {isMobile && navPilot && <ShellMobileTop navigate={shellNavigate} />}
          {isMobile && !navPilot && (() => {
            const now = new Date();
            const days = ["Ne", "Po", "Út", "St", "Čt", "Pá", "So"];
            const months = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];
            const dayLabel = `${days[now.getDay()]} ${now.getDate()}. ${months[now.getMonth()]}`;
            return (
              <div className="mob-topbar" onClick={() => {
                if (page === "dashboard") {
                  document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
                } else {
                  setPage("dashboard");
                }
              }}>
                <span className="mob-topbar-brand">Zen<span>tero</span></span>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 12, color: "var(--text-3)", fontFamily: "var(--font-ui)", fontWeight: 500 }}>{dayLabel}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); setCmdOpen(true); }}
                    style={{ background: "none", border: "none", padding: "4px", display: "flex", alignItems: "center", color: "var(--text-3)", cursor: "pointer" }}
                  >
                    <Icon name="search" size={17} color="var(--text-3)" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })()}
          {isMobile && pullY > 0 && (
            <div style={{
              position: "fixed",
              top: "calc(46px + env(safe-area-inset-top, 0px))",
              left: "50%",
              transform: `translateX(-50%) translateY(${Math.min(pullY - 10, 48)}px)`,
              zIndex: 190,
              width: 34, height: 34,
              borderRadius: "50%",
              background: "var(--surface)",
              border: "1px solid var(--border-soft)",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 2px 12px rgba(0,0,0,.18)",
              opacity: Math.min(pullY / PTR_THRESHOLD, 1),
              transition: refreshing ? "transform .2s ease" : "none",
            }}>
              <span style={refreshing ? { display: "flex", animation: "spin 0.8s linear infinite" } : {
                display: "flex",
                transform: `rotate(${(pullY / PTR_THRESHOLD) * 270}deg)`,
              }}>
                <Icon name="refresh-cw" size={15} color="var(--accent)" strokeWidth={2.2} />
              </span>
            </div>
          )}
          {isMobile ? (
            <main
              {...edgeSwipeHandlers}
              style={{ flex: 1, minWidth: 0, width: "100%", overflowY: "auto", position: "relative", paddingBottom: "var(--mobile-main-bottom-padding)", overscrollBehaviorY: "auto", WebkitOverflowScrolling: "touch" }}
            >
              {!canEditContent && (
                <div
                  role="status"
                  style={{
                    display: "flex", alignItems: "center", gap: 8,
                    margin: "8px 12px 0",
                    padding: "8px 12px", borderRadius: 10,
                    background: "var(--accent-soft, rgba(227,168,80,0.12))",
                    border: "1px solid var(--border-h, rgba(227,168,80,0.3))",
                    color: "var(--text-2, #94a3b8)", fontSize: 13, lineHeight: 1.35,
                  }}
                >
                  <span aria-hidden="true">👁️</span>
                  <span>Máš roli <strong>viewer</strong> — obsah tohoto prostoru je jen ke čtení.</span>
                </div>
              )}
              <PageTransition pageKey={page}>
                <Suspense fallback={<PageLoader />}>
                  {page === "dashboard" && <PageErrorBoundary label="Přehled"><DashboardPage /></PageErrorBoundary>}
                  {page === "projects" && <PageErrorBoundary label="Projekty"><ProjectsPage /></PageErrorBoundary>}
                  {page === "project-detail" && <PageErrorBoundary label="Detail projektu"><ProjectDetailPage /></PageErrorBoundary>}
                  {page === "tasks" && <PageErrorBoundary label="Úkoly"><TasksPage /></PageErrorBoundary>}
                  {page === "timeline" && <PageErrorBoundary label="Plán"><TimelinePage /></PageErrorBoundary>}
                  {page === "tags" && <PageErrorBoundary label={tagsTitle}><TagsPage /></PageErrorBoundary>}
                  {page === "notes" && <PageErrorBoundary label="Poznámky"><NotesPage /></PageErrorBoundary>}
                  {page === "workspace-settings" && <PageErrorBoundary label="Nastavení"><WorkspaceSettingsPage initialTab="workspace" /></PageErrorBoundary>}
                  {page === "notifications" && navPilot && <PageErrorBoundary label="Upozornění"><NotificationsPage /></PageErrorBoundary>}
                  {page === "team" && <PageErrorBoundary label="Tým"><WorkspaceSettingsPage initialTab="members" /></PageErrorBoundary>}
                  {page === "user-profile" && <PageErrorBoundary label="Nastavení"><WorkspaceSettingsPage initialTab="account" /></PageErrorBoundary>}
                  {page === "quick-todos" && <PageErrorBoundary label="Rychlý seznam"><QuickTodosPage /></PageErrorBoundary>}
                  {page === "admin" && isSystemAdmin && <PageErrorBoundary label="Administrace"><AdminPage /></PageErrorBoundary>}
                  {page === "admin-users" && isSystemAdmin && <PageErrorBoundary label="Uživatelé"><AdminUsersPage /></PageErrorBoundary>}
                  {(page === "admin" || page === "admin-users") && !systemAdminKnown && <div className="page-loading" role="status" style={{ padding: 40, color: "var(--text-3)" }}>Ověřuji oprávnění…</div>}
                </Suspense>
              </PageTransition>
            </main>
          ) : (
            <div className={`workspace-frame${workspaceScrolled ? " is-scrolled" : ""}`}>
              <div className="workspace-scroll main" onScroll={handleWorkspaceScroll}>
                <main {...edgeSwipeHandlers}>
                  {!canEditContent && (
                    <div
                      role="status"
                      style={{
                        display: "flex", alignItems: "center", gap: 8,
                        margin: "12px 20px 0",
                        padding: "8px 12px", borderRadius: 10,
                        background: "var(--accent-soft, rgba(227,168,80,0.12))",
                        border: "1px solid var(--border-h, rgba(227,168,80,0.3))",
                        color: "var(--text-2, #94a3b8)", fontSize: 13, lineHeight: 1.35,
                      }}
                    >
                      <span aria-hidden="true">👁️</span>
                      <span>Máš roli <strong>viewer</strong> — obsah tohoto prostoru je jen ke čtení.</span>
                    </div>
                  )}
                  <PageTransition pageKey={page}>
                    <Suspense fallback={<PageLoader />}>
                      {page === "dashboard" && <PageErrorBoundary label="Přehled"><DashboardPage /></PageErrorBoundary>}
                      {page === "projects" && <PageErrorBoundary label="Projekty"><ProjectsPage /></PageErrorBoundary>}
                      {page === "project-detail" && <PageErrorBoundary label="Detail projektu"><ProjectDetailPage /></PageErrorBoundary>}
                      {page === "tasks" && <PageErrorBoundary label="Úkoly"><TasksPage /></PageErrorBoundary>}
                      {page === "timeline" && <PageErrorBoundary label="Plán"><TimelinePage /></PageErrorBoundary>}
                      {page === "tags" && <PageErrorBoundary label={tagsTitle}><TagsPage /></PageErrorBoundary>}
                      {page === "notes" && <PageErrorBoundary label="Poznámky"><NotesPage /></PageErrorBoundary>}
                      {page === "workspace-settings" && <PageErrorBoundary label="Nastavení"><WorkspaceSettingsPage initialTab="workspace" /></PageErrorBoundary>}
                      {page === "notifications" && navPilot && <PageErrorBoundary label="Upozornění"><NotificationsPage /></PageErrorBoundary>}
                      {page === "team" && <PageErrorBoundary label="Tým"><WorkspaceSettingsPage initialTab="members" /></PageErrorBoundary>}
                      {page === "user-profile" && <PageErrorBoundary label="Nastavení"><WorkspaceSettingsPage initialTab="account" /></PageErrorBoundary>}
                      {page === "quick-todos" && <PageErrorBoundary label="Rychlý seznam"><QuickTodosPage /></PageErrorBoundary>}
                      {page === "admin" && isSystemAdmin && <PageErrorBoundary label="Administrace"><AdminPage /></PageErrorBoundary>}
                      {page === "admin-users" && isSystemAdmin && <PageErrorBoundary label="Uživatelé"><AdminUsersPage /></PageErrorBoundary>}
                      {(page === "admin" || page === "admin-users") && !systemAdminKnown && <div className="page-loading" role="status" style={{ padding: 40, color: "var(--text-3)" }}>Ověřuji oprávnění…</div>}
                    </Suspense>
                  </PageTransition>
                </main>
              </div>
            </div>
          )}

          {taskDetail && (
            <ErrorBoundary inline label="Task drawer">
              <Suspense fallback={null}><TaskDrawer /></Suspense>
            </ErrorBoundary>
          )}

          {cmdOpen && (
            <ErrorBoundary inline label="Command palette">
              <Suspense fallback={null}>
                {navPilot ? <SearchPalette onClose={() => setCmdOpen(false)} /> : <CommandPalette onClose={() => setCmdOpen(false)} />}
              </Suspense>
            </ErrorBoundary>
          )}

          {shortcutsOpen && (
            <ErrorBoundary inline label="Shortcut helper">
              <Suspense fallback={null}><ShortcutHelper onClose={() => setShortcutsOpen(false)} /></Suspense>
            </ErrorBoundary>
          )}

          {weeklyCleanupOpen && (
            <Suspense fallback={null}>
              <WeeklyCleanup onClose={() => setWeeklyCleanupOpen(false)} />
            </Suspense>
          )}

          {aiTriageOpen && (
            <Suspense fallback={null}>
              <AIInboxTriage onClose={() => setAiTriageOpen(false)} />
            </Suspense>
          )}
        </div>
        {isMobile && splashDone && !navPilot && !hideMobileFab && canEditContent && <MobileFAB />}
        {isMobile && splashDone && (navPilot
          ? <ShellMobileDock navigate={shellNavigate} />
          : <Suspense fallback={null}><MobileNav toggleDk={() => setDk(!dk)} /></Suspense>)}
      </div>
    </>
  );
}

export default function MichalTasks() {
  return (
    <ErrorBoundary label="Aplikace">
      <ToastProvider>
        <AppProvider>
          <ConfirmProvider>
            <AuthGate>
              <ErrorBoundary>
                <AppShell />
              </ErrorBoundary>
              <Suspense fallback={null}><WhatsNew /></Suspense>
            </AuthGate>
            <AppUpdatePrompt />
          </ConfirmProvider>
        </AppProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
