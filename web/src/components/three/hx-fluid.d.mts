export interface HXFluidOptions {
  /** Density falloff amount, from 0 through 1. Default 0.08. */
  softness?: number
  /** Ambient current only, 0 to 2. Default 0.50. */
  airflow?: number
  pointerSurface?: HTMLElement
  onReady?: () => void
  onFallback?: (error: unknown) => void
}
export function mountHXFluid(host: HTMLElement, options?: HXFluidOptions): () => void
