"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import DesignGallery, { resolveProjectIndexFromHash } from "./DesignGallery";
import LandingMask from "./LandingMask";
import { useLandingMask } from "./LandingMaskContext";

const subscribeNoop = () => () => {};
const getServerHashIndex = () => -1;
const getClientHashIndex = () =>
  typeof window === "undefined"
    ? -1
    : resolveProjectIndexFromHash(window.location.hash);

export default function DesignsView() {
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
  const initialIndex = hashIndex >= 0 ? hashIndex : 0;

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
