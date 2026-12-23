"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

export type LandingMaskStatus = "active" | "dropping" | "dismissed";

export interface LandingMaskContextValue {
  status: LandingMaskStatus;
  isVisible: boolean; // status === "active" || status === "dropping"
  introComplete: boolean;
  finishIntro: () => void;
  canLoadDesigns: boolean; // status !== "active"
  sharedNoteId: string | null;
  startDrop: () => void;
  finishDrop: () => void;
}

const LandingMaskContext = createContext<LandingMaskContextValue | null>(null);

const locationListeners = new Set<() => void>();
let teardownLocationSync: (() => void) | null = null;

function notifyLocationListeners() {
  for (const listener of locationListeners) {
    listener();
  }
}

function installLocationSync() {
  if (typeof window === "undefined" || teardownLocationSync) return;

  const scheduleNotify = () => {
    queueMicrotask(notifyLocationListeners);
  };

  const originalPushState = window.history.pushState;
  const originalReplaceState = window.history.replaceState;

  const wrappedPushState: History["pushState"] = function pushState(this: History, ...args) {
    Reflect.apply(originalPushState, this, args);
    scheduleNotify();
  };

  const wrappedReplaceState: History["replaceState"] = function replaceState(this: History, ...args) {
    Reflect.apply(originalReplaceState, this, args);
    scheduleNotify();
  };

  window.history.pushState = wrappedPushState;
  window.history.replaceState = wrappedReplaceState;
  window.addEventListener("popstate", notifyLocationListeners);
  window.addEventListener("hashchange", notifyLocationListeners);

  teardownLocationSync = () => {
    window.removeEventListener("popstate", notifyLocationListeners);
    window.removeEventListener("hashchange", notifyLocationListeners);
    if (window.history.pushState === wrappedPushState) {
      window.history.pushState = originalPushState;
    }
    if (window.history.replaceState === wrappedReplaceState) {
      window.history.replaceState = originalReplaceState;
    }
    teardownLocationSync = null;
  };
}

function subscribeLocationSearch(listener: () => void) {
  locationListeners.add(listener);
  installLocationSync();
  return () => {
    locationListeners.delete(listener);
    if (locationListeners.size === 0) {
      teardownLocationSync?.();
    }
  };
}

function getClientSearchSnapshot() {
  return typeof window === "undefined" ? "" : window.location.search;
}

function getServerSearchSnapshot() {
  return "";
}

const SHARED_NOTE_PATH_RE = /^\/n\/([^/]+)\/?$/;

function parseSharedNoteFromPathname(pathname: string): string | null {
  const match = SHARED_NOTE_PATH_RE.exec(pathname);
  if (!match) return null;
  let raw = match[1];
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // Keep raw segment if malformed percent-encoding.
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseSharedNoteId(search: string): string | null {
  if (!search) return null;
  const raw = new URLSearchParams(search).get("note");
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function LandingMaskProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const search = useSyncExternalStore(
    subscribeLocationSearch,
    getClientSearchSnapshot,
    getServerSearchSnapshot,
  );
  const pathSharedNoteId = useMemo(() => parseSharedNoteFromPathname(pathname), [pathname]);
  const querySharedNoteId = useMemo(() => parseSharedNoteId(search), [search]);
  const sharedNoteId = pathSharedNoteId ?? querySharedNoteId;
  const isSharedRoute = pathSharedNoteId !== null || (pathname === "/" && querySharedNoteId !== null);
  const [introComplete, setIntroComplete] = useState(false);
  const finishIntro = useCallback(() => setIntroComplete(true), []);
  const [prevRoute, setPrevRoute] = useState({ pathname, search });
  const [status, setStatus] = useState<LandingMaskStatus>(() =>
    pathname === "/" || pathSharedNoteId !== null ? "active" : "dismissed",
  );

  // A return via the brand or browser history should lead to the wall, not
  // immediately replace the home URL with the first exhibit again.
  if (pathname !== prevRoute.pathname || search !== prevRoute.search) {
    setPrevRoute({ pathname, search });
    if (isSharedRoute) {
      if (status !== "active") setStatus("active");
    } else if (pathname === "/" && (prevRoute.pathname !== "/" || parseSharedNoteId(prevRoute.search))) {
      setIntroComplete(true);
      setStatus("active");
    } else if (pathname !== prevRoute.pathname && status !== "dismissed") {
      setStatus("dismissed");
    }
  }

  const startDrop = useCallback(() => {
    setStatus((current) => (current === "active" ? "dropping" : current));
  }, []);

  const finishDrop = useCallback(() => {
    setStatus("dismissed");
  }, []);

  const value = useMemo<LandingMaskContextValue>(
    () => ({
      status,
      isVisible: status === "active" || status === "dropping",
      introComplete: introComplete || status !== "active" || isSharedRoute,
      finishIntro,
      canLoadDesigns: status !== "active",
      sharedNoteId,
      startDrop,
      finishDrop,
    }),
    [status, sharedNoteId, startDrop, finishDrop, introComplete, finishIntro, isSharedRoute],
  );

  return <LandingMaskContext.Provider value={value}>{children}</LandingMaskContext.Provider>;
}

export function useLandingMask(): LandingMaskContextValue {
  const context = useContext(LandingMaskContext);
  if (!context) {
    throw new Error("useLandingMask must be used within a LandingMaskProvider");
  }
  return context;
}
