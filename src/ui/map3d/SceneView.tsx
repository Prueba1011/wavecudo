"use client";
// The three.js scene (placeholder until task 6 of spec 4).
import { useEffect } from "react";
import type { SceneProps } from "./types";

export default function SceneView({ onReady }: SceneProps) {
  useEffect(() => {
    onReady?.();
  }, [onReady]);
  return <div data-testid="scene" style={{ width: "100%", height: "100%" }} />;
}
