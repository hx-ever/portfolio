"use client";

import { useEffect } from "react";
import { printConsoleMessage } from "./consoleMessage";

export default function EasterEggs() {
  useEffect(() => {
    printConsoleMessage();
  }, []);

  return null;
}
