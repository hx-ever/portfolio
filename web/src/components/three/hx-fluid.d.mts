export interface HXFluidOptions {
  pointerSurface?: HTMLElement
  onReady?: () => void
  onFallback?: (error: unknown) => void
}
export function mountHXFluid(host: HTMLElement, options?: HXFluidOptions): () => void
