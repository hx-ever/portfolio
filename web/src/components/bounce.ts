// 01 Bounce. SVG viewBox 0 0 24 24. Progress runs from Send (0) to Share (1).
export const duration = 530;
export const trays = [
  "M12 20H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2h1.5",
  "M12 20h6a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1.5",
];

export function bounce(t: number) {
  const ease = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const pulse = (a: number, b: number, c: number) => ease(a, b) - ease(b, c);
  const load = pulse(0, 0.18, 0.38);
  const jump = pulse(0.18, 0.45, 0.74);
  const land = pulse(0.45, 0.73, 1);
  const p = ease(0.2, 0.65);
  const y = 6.6 - 3.6 * p + 2 * load - 3.8 * jump + 0.7 * land;
  const w = 4.66 - 0.66 * p + 0.7 * load - 1.1 * jump;
  const h = 10.8 + 1.2 * p - 2.2 * load + 1.7 * jump - 0.6 * land;
  const q = ease(0.28, 0.89);
  return {
    d: `M12 ${y + h}L12 ${y} M${12 - w} ${y + w}L12 ${y}L${12 + w} ${y + w}`,
    stroke: 1.96 - 0.21 * ease(0, 1),
    scale: 1 - 0.075 * load + 0.045 * jump - 0.012 * land,
    trayTransform: `translate(12 20) scale(${1 + 0.105 * pulse(0.44, 0.7, 1)} 1) translate(-12 -20)`,
    dash: q + " 2",
    opacity: Math.min(1, q * 12),
  };
}
