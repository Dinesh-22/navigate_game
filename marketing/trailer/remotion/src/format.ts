import { useVideoConfig } from "remotion";

/** Landscape fills the frame. Vertical shows a 4:5 window onto the footage, with type on its own band below. */
export function useFormat() {
  const { width, height } = useVideoConfig(), vertical = height > width;
  return { vertical, width, height, window: vertical ? { top: 130, height: 1180 } : { top: 0, height } };
}
