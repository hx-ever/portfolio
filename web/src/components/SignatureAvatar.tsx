"use client";

import { useId } from "react";
import {
  generateSignatureAvatar,
  type AvatarNotchClock,
} from "@/lib/signatureAvatar";
import styles from "./SignatureAvatar.module.css";

export interface SignatureAvatarProps {
  signature?: string | null;
  size?: 24 | 32;
  reveal?: boolean;
  className?: string;
}

function rotatePoint(
  x: number,
  y: number,
  center: number,
  clock: AvatarNotchClock,
): [number, number] {
  switch (clock) {
    case 12:
      return [x, y];
    case 3:
      return [2 * center - y, x];
    case 6:
      return [2 * center - x, 2 * center - y];
    case 9:
      return [y, 2 * center - x];
  }
}

function buildNotchedDiscPath(size: 24 | 32, clock: AvatarNotchClock): string {
  const c = size / 2;
  const r = c - 1;
  const rimHalfWidth = size === 32 ? 1.8 : 1.5;
  const floorHalfWidth = size === 32 ? 1.2 : 0.95;
  const floorY = size === 32 ? 2.75 : 2.5;
  const arcY = c - Math.sqrt(r * r - rimHalfWidth * rimHalfWidth);

  const [sx, sy] = rotatePoint(c + rimHalfWidth, arcY, c, clock);
  const [ex, ey] = rotatePoint(c - rimHalfWidth, arcY, c, clock);
  const [flx, fly] = rotatePoint(c - floorHalfWidth, floorY, c, clock);
  const [frx, fry] = rotatePoint(c + floorHalfWidth, floorY, c, clock);

  return [
    `M ${sx.toFixed(3)} ${sy.toFixed(3)}`,
    `A ${r} ${r} 0 1 1 ${ex.toFixed(3)} ${ey.toFixed(3)}`,
    `L ${flx.toFixed(3)} ${fly.toFixed(3)}`,
    `L ${frx.toFixed(3)} ${fry.toFixed(3)}`,
    "Z",
  ].join(" ");
}

interface MonogramTypography {
  fontSize: number;
  fontWeight: number;
  letterSpacing: string;
  yOffset: number;
}

function getMonogramTypography(
  size: 24 | 32,
  monogram: string,
  isCjk: boolean,
): MonogramTypography {
  const charCount = Array.from(monogram).length;

  if (isCjk) {
    if (charCount >= 2) {
      return size === 32
        ? { fontSize: 10.5, fontWeight: 500, letterSpacing: "-0.02em", yOffset: 0.1 }
        : { fontSize: 8, fontWeight: 500, letterSpacing: "-0.02em", yOffset: 0.1 };
    }
    return size === 32
      ? { fontSize: 13, fontWeight: 500, letterSpacing: "0", yOffset: 0.1 }
      : { fontSize: 10, fontWeight: 500, letterSpacing: "0", yOffset: 0.1 };
  }

  if (charCount >= 2) {
    return size === 32
      ? { fontSize: 11.75, fontWeight: 600, letterSpacing: "0.02em", yOffset: 0.35 }
      : { fontSize: 9.25, fontWeight: 600, letterSpacing: "0.02em", yOffset: 0.25 };
  }

  return size === 32
    ? { fontSize: 14, fontWeight: 600, letterSpacing: "0", yOffset: 0.35 }
    : { fontSize: 11, fontWeight: 600, letterSpacing: "0", yOffset: 0.25 };
}

export function SignatureAvatar({
  signature,
  size = 32,
  reveal = false,
  className,
}: SignatureAvatarProps) {
  const rawId = useId().replace(/:/g, "");
  const sheenId = `sig-av-${rawId}-sheen`;
  const clipId = `sig-av-${rawId}-clip`;
  const spec = generateSignatureAvatar(signature);

  const center = size / 2;
  const radius = center - 1;
  const innerRadius = radius - 1.1;
  const discPath =
    spec.notchClock !== null ? buildNotchedDiscPath(size, spec.notchClock) : "";
  const rootClassName = className ? `${styles.root} ${className}` : styles.root;

  const typography = !spec.neutral
    ? getMonogramTypography(size, spec.monogram, spec.isCjk)
    : null;

  return (
    <svg
      className={rootClassName}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-reveal={reveal ? "true" : undefined}
      data-neutral={spec.neutral ? "true" : "false"}
      data-palette={spec.palette.id}
      data-notch={spec.notchClock ?? undefined}
    >
      <defs>
        <linearGradient id={sheenId} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity={spec.neutral ? 0.06 : 0.1} />
          <stop offset="46%" stopColor="#ffffff" stopOpacity="0.015" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.24" />
        </linearGradient>
        {!spec.neutral && (
          <clipPath id={clipId}>
            <path d={discPath} />
          </clipPath>
        )}
      </defs>

      {spec.neutral ? (
        <>
          <circle cx={center} cy={center} r={radius} fill={spec.palette.face} />
          <circle cx={center} cy={center} r={radius} fill={`url(#${sheenId})`} />
          <circle
            cx={center}
            cy={center}
            r={innerRadius}
            stroke="#ffffff"
            strokeOpacity="0.045"
            strokeWidth="0.75"
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            stroke={spec.palette.rim}
            strokeWidth="1"
          />
          <circle
            cx={center}
            cy={center}
            r={size === 32 ? 4.2 : 3.2}
            stroke={spec.palette.rim}
            strokeOpacity="0.35"
            strokeWidth="0.75"
          />
          <circle
            cx={center}
            cy={center}
            r={size === 32 ? 1.6 : 1.25}
            fill={spec.palette.text}
            fillOpacity="0.42"
          />
        </>
      ) : (
        <>
          <path d={discPath} fill={spec.palette.face} />
          <path d={discPath} fill={`url(#${sheenId})`} />
          <circle
            cx={center}
            cy={center}
            r={innerRadius}
            clipPath={`url(#${clipId})`}
            stroke="#ffffff"
            strokeOpacity="0.045"
            strokeWidth="0.75"
          />
          <path
            d={discPath}
            stroke={spec.palette.rim}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          {typography && (
            <text
              x={center}
              y={center + typography.yOffset}
              fill={spec.palette.text}
              textAnchor="middle"
              dominantBaseline="central"
              style={{
                fontFamily: "var(--font-display), var(--font-body), sans-serif",
                fontSize: `${typography.fontSize}px`,
                fontWeight: typography.fontWeight,
                letterSpacing: typography.letterSpacing,
              }}
            >
              {spec.monogram}
            </text>
          )}
        </>
      )}
    </svg>
  );
}

export default SignatureAvatar;
