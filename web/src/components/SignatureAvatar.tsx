"use client";

import { useId, type CSSProperties } from "react";
import { generateSignatureAvatar } from "@/lib/signatureAvatar";
import styles from "./SignatureAvatar.module.css";

export interface SignatureAvatarProps {
  signature?: string | null;
  size?: 24 | 32;
  reveal?: boolean;
  className?: string;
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
  const spec = generateSignatureAvatar(signature);

  const center = size / 2;
  const radius = center - 1;
  const innerRadius = radius - 1.15;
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
      style={{ "--avatar-size": `${size}px` } as CSSProperties}
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-reveal={reveal ? "true" : undefined}
      data-neutral={spec.neutral ? "true" : "false"}
      data-palette={spec.palette.id}
    >
      <defs>
        <linearGradient id={sheenId} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#fcf7ee" stopOpacity={spec.neutral ? 0.04 : 0.07} />
          <stop offset="46%" stopColor="#fcf7ee" stopOpacity="0.015" />
          <stop offset="100%" stopColor="#1b1713" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      <circle cx={center} cy={center} r={radius} fill={spec.palette.face} />
      <circle cx={center} cy={center} r={radius} fill={`url(#${sheenId})`} />
      <circle
        cx={center}
        cy={center}
        r={innerRadius}
        stroke="#fcf7ee"
        strokeOpacity="0.06"
        strokeWidth="0.75"
      />
      <circle
        cx={center}
        cy={center}
        r={radius}
        stroke={spec.palette.rim}
        strokeWidth="1.25"
      />

      {spec.neutral ? (
        <>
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
        typography && (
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
        )
      )}
    </svg>
  );
}

export default SignatureAvatar;
