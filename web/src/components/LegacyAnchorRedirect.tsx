"use client";

import { useEffect } from "react";

export default function LegacyAnchorRedirect({ projectIds }: { projectIds: string[] }) {
  useEffect(() => {
    const checkHash = () => {
      const { hash, search } = window.location;
      let projectId: string;
      try {
        projectId = decodeURIComponent(hash.slice(1));
      } catch {
        return;
      }
      if (projectIds.includes(projectId)) {
        window.location.replace(`/designs${search}#${projectId}`);
      }
    };
    checkHash();
    window.addEventListener("hashchange", checkHash);
    return () => window.removeEventListener("hashchange", checkHash);
  }, [projectIds]);

  return null;
}
