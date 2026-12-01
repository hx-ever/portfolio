export const MASCOT_MODEL_URL = "/m_7-web-v4.glb";

// Padded vertical envelope in the fitted model’s local units.
export const SAFE_BOUNDS = {
  peakLocal: 1.185,
  feetLocal: -1.095,
  /** Clearance kept between his highest point and the nav's bottom edge. */
  navMarginPx: 24,
  /** Clearance kept between his feet and the bottom of his canvas. */
  bottomMarginPx: 8,
} as const;
