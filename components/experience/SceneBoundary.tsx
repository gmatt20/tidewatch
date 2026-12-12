"use client";

import { Component, useSyncExternalStore, type ReactNode } from "react";

/** Hides the 3D scene if it throws, so the rest of the briefing still works. */
export class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[TideWatch] 3D scene failed, showing the 2D view instead.", error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export const hasWebGL = () => {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
};

const noSubscribe = () => () => {};
let webglCache: boolean | undefined;

/** True when the browser can render WebGL. Always false during server rendering. */
export const useWebGL = () =>
  useSyncExternalStore(
    noSubscribe,
    () => (webglCache ??= hasWebGL()),
    () => false,
  );
