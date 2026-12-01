"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState } from "react";

export type LandingMaskStatus = "active" | "dropping" | "dismissed";

export interface LandingMaskContextValue {
  status: LandingMaskStatus;
  isVisible: boolean; // status === "active" || status === "dropping"
  canLoadDesigns: boolean; // status !== "active"
  startDrop: () => void;
  finishDrop: () => void;
}

const LandingMaskContext = createContext<LandingMaskContextValue | null>(null);

export function LandingMaskProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const [entryPath] = useState(pathname);
  const [status, setStatus] = useState<LandingMaskStatus>(() =>
    pathname === "/" || pathname === "/designs" ? "active" : "dismissed",
  );

  // A history navigation can leave the introduction before its drop completes.
  if (pathname !== entryPath && status !== "dismissed") setStatus("dismissed");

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
      canLoadDesigns: status !== "active",
      startDrop,
      finishDrop,
    }),
    [status, startDrop, finishDrop],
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
