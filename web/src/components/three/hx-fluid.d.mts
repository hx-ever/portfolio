export interface HXFluidOptions {
  softness?: number
  airflow?: number
  pointerSurface?: HTMLElement
  isFading: () => boolean
  onReady: () => void
  onFallback: (error: unknown) => void
  onInteract: () => void
  onComplete: () => void
}
export function mountHXFluid(host: HTMLElement, options: HXFluidOptions): () => void
