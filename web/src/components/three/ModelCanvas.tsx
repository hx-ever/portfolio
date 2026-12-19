"use client";

import { Component, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type ModelCanvasRenderer from "./ModelCanvasRenderer";
import styles from "./ModelCanvas.module.css";

let webGLAvailable: boolean | undefined;

export function supportsWebGL(): boolean {
  if (typeof document === "undefined") return false;
  if (webGLAvailable !== undefined) return webGLAvailable;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    webGLAvailable = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webGLAvailable = false;
  }
  return webGLAvailable;
}

export type ModelLoader<Props extends object> = () => Promise<{ default: ComponentType<Props> }>;

interface ModelCanvasProps<Props extends object> {
  enabled?: boolean;
  paused?: boolean;
  loadModel: ModelLoader<Props>;
  modelProps: Props;
  cameraPosition?: [number, number, number];
  fov?: number;
  className?: string;
  fallback?: ReactNode;
  onUnavailable?: () => void;
}

class ModelBoundary extends Component<{ onFailure: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFailure();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Load the renderer and scene together near the viewport. */
export default function ModelCanvas<Props extends object>({
  enabled = true,
  paused = false,
  loadModel,
  modelProps,
  cameraPosition = [0, 0, 6],
  fov = 32,
  className,
  fallback,
  onUnavailable,
}: ModelCanvasProps<Props>) {
  const ref = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<{
    Renderer: typeof ModelCanvasRenderer;
    Model: ComponentType<Props>;
  } | null>(null);
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const handlesFailure = Boolean(fallback || onUnavailable);
  const handleFailure = useCallback(() => {
    setFailed(true);
    onUnavailable?.();
  }, [onUnavailable]);

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || failed) return;

    let disposed = false;
    if (handlesFailure) el.addEventListener("webglcontextlost", handleFailure, true);
    const mountObserver = new IntersectionObserver(
      ([entry]) => {
        if (disposed || !entry.isIntersecting) return;
        mountObserver.disconnect();
        if (!supportsWebGL()) {
          handleFailure();
          return;
        }
        setLoading(true);
        // Resolve both modules before mounting the canvas so there is no
        // second loading boundary between the renderer and the model.
        Promise.all([import("./ModelCanvasRenderer"), loadModel()])
          .then(([renderer, model]) => {
            if (!disposed) setScene({ Renderer: renderer.default, Model: model.default });
          })
          .catch((error: unknown) => {
            if (disposed) return;
            handleFailure();
            console.error("The 3D scene could not load.", error);
          });
      },
      { rootMargin: "72px 0px" },
    );
    mountObserver.observe(el);

    const activeObserver = new IntersectionObserver(
      ([entry]) => {
        if (!disposed) setActive(entry.isIntersecting);
      },
      { rootMargin: "120px" },
    );
    activeObserver.observe(el);

    return () => {
      disposed = true;
      mountObserver.disconnect();
      activeObserver.disconnect();
      if (handlesFailure) el.removeEventListener("webglcontextlost", handleFailure, true);
    };
  }, [enabled, failed, handleFailure, handlesFailure, loadModel]);

  const renderedScene = enabled && scene && (
    <scene.Renderer active={active} paused={paused} cameraPosition={cameraPosition} fov={fov}>
      <scene.Model {...modelProps} />
    </scene.Renderer>
  );

  return (
    <div
      ref={ref}
      className={className}
      style={{ width: "100%", height: "100%", position: "relative" }}
    >
      {enabled && failed ? fallback : renderedScene ? (
        handlesFailure ? (
          <ModelBoundary onFailure={handleFailure}>{renderedScene}</ModelBoundary>
        ) : renderedScene
      ) : enabled && loading ? (
        <div className={styles.loading} data-visible="true" aria-hidden="true" />
      ) : null}
    </div>
  );
}
