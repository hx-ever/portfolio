"use client";

import { useLayoutEffect, useRef } from "react";
import { SHOWCASES } from "@/lib/sections";
import DotRail from "./DotRail";
import LandingMask from "./LandingMask";
import { useLandingMask } from "./LandingMaskContext";
import Showcase from "./Showcase";

export default function DesignsView() {
  const { status, isVisible, canLoadDesigns, finishDrop } = useLandingMask();
  const main = useRef<HTMLElement>(null);
  const pendingTarget = useRef<HTMLElement | null>(null);
  const enteredWork = useRef(false);

  useLayoutEffect(() => {
    if (status === "dismissed") {
      // The inert wrapper and the document scroll lock are gone in this commit.
      const target = pendingTarget.current;
      if (target) {
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start", behavior: "auto" });
        pendingTarget.current = null;
      } else if (enteredWork.current) {
        main.current?.focus({ preventScroll: true });
      }
      return;
    }
    enteredWork.current = status === "dropping";
    function dismissForProject() {
      let id: string;
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!SHOWCASES.some((section) => section.id === id)) return;
      const target = document.getElementById(id);
      if (target) {
        pendingTarget.current = target;
        finishDrop();
      }
    }
    dismissForProject();
    window.addEventListener("hashchange", dismissForProject);
    return () => window.removeEventListener("hashchange", dismissForProject);
  }, [status, finishDrop]);

  return (
    <>
      {isVisible ? <LandingMask /> : null}
      <div inert={isVisible || undefined}>
        <DotRail />
        <main ref={main} id="main-content" tabIndex={-1}>
          <h1 className="sr-only">Selected designs by Hsu Hsin-Wei</h1>
          {SHOWCASES.map((section) => (
            <Showcase key={section.id} section={section} enabled={canLoadDesigns} />
          ))}
        </main>
      </div>
    </>
  );
}
