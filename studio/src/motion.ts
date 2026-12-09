// Shared motion vocabulary. The CSS custom properties in styles.css (--ease-*, --t-*)
// use the same curves and durations, so 3D, SVG and DOM motion feel like one system.
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeInOutQuint = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
export const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
export const smoothstep = (a: number, b: number, t: number) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
/** Frame-rate independent exponential approach: fraction to move this frame. */
export const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export const DUR = { quick: 180, base: 420, slow: 900, camera: 1500, explode: 1900, intro: 2600 } as const;
