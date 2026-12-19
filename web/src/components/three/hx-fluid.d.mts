export interface HXPose {
  source: HTMLCanvasElement | HTMLImageElement
  rect: { left: number; top: number; width: number; height: number }
  still: boolean
}

export interface HXFluidOptions {
  softness?: number
  airflow?: number
  pointerSurface?: HTMLElement
  getPose: () => HXPose | null
  isFading: () => boolean
  onReady: () => void
  onFallback: (error: unknown) => void
  onInteract: () => void
  onTransition: (opacity: number, still: boolean) => void
  onComplete: () => void
}
export function mountHXFluid(host: HTMLElement, options: HXFluidOptions): () => void
