"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { usePathname } from "next/navigation";
import DesignGallery, { resolveProjectIndexFromHash } from "./DesignGallery";
import LandingMask from "./LandingMask";
import { useLandingMask } from "./LandingMaskContext";

const subscribeNoop = () => () => {};
const getServerHashIndex = () => -1;
const getClientHashIndex = () => resolveProjectIndexFromHash(window.location.hash);

export default function DesignsView({ projectIndex = 0 }: { projectIndex?: number }) {
  const { status, isVisible, canLoadDesigns, sharedNoteId, finishDrop } =
    useLandingMask();
  const mainRef = useRef<HTMLElement>(null);
  const enteredWork = useRef(false);
  const deepLinked = useRef(false);

  const hashIndex = useSyncExternalStore(
    subscribeNoop,
    getClientHashIndex,
    getServerHashIndex,
  );
  // Next exposes the destination before window.location changes. Only a
  // legacy fragment can bypass the wall; the previous URL cannot.
  const pathname = usePathname();
  const pathIndex = pathname.startsWith("/designs/")
    ? resolveProjectIndexFromHash(pathname.slice("/designs/".length))
    : -1;
  const initialIndex = hashIndex >= 0 ? hashIndex : pathIndex >= 0 ? pathIndex : projectIndex;

  useLayoutEffect(() => {
    if (status === "dismissed") {
      if (deepLinked.current || enteredWork.current) {
        mainRef.current?.focus({ preventScroll: true });
        deepLinked.current = false;
        enteredWork.current = false;
      }
      return;
    }

    enteredWork.current = status === "dropping";
    if (sharedNoteId) return;

    if (hashIndex >= 0) {
      deepLinked.current = true;
      finishDrop();
    }
  }, [status, sharedNoteId, hashIndex, finishDrop]);

  const handleDismissLandingForHash = useCallback(() => {
    if (sharedNoteId) return;
    deepLinked.current = true;
    finishDrop();
  }, [finishDrop, sharedNoteId]);

  return (
    <>
      {isVisible ? <LandingMask /> : null}
      <div inert={isVisible || undefined}>
        <DesignGallery
          initialIndex={initialIndex}
          landingVisible={isVisible}
          canLoadDesigns={canLoadDesigns}
          sharedNoteId={sharedNoteId}
          mainRef={mainRef}
          onDismissLandingForHash={handleDismissLandingForHash}
        />
      </div>
    </>
  );
}
