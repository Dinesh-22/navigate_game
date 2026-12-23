import { colorCorrection } from "@remotion/effects/color-correction";
import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, interpolate, Interactive, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { useFormat } from "../format";

type Look = "golden" | "day" | "night" | "interface";
/** Light primary corrections that match neighbouring shots. The picture stays the game's own. */
const LOOKS = {
  golden: { exposure: 0.22, contrast: 1.07, pivot: 0.42, shadows: 0.1, highlights: -0.06, vibrance: 0.1 },
  day: { exposure: 0.05, contrast: 1.07, pivot: 0.45, temperature: 0.03, tint: -0.035, highlights: -0.08, saturation: 0.98 },
  night: { exposure: 0.26, contrast: 1.04, pivot: 0.35, shadows: 0.12, highlights: -0.22 },
  interface: { contrast: 1.02 },
} as const;

type Props = {
  readonly clip: string;
  /** First source frame. Every source frame is one frame the game rendered. */
  readonly start: number;
  readonly look?: Look;
  /** Slow push, as final scale. Below 1 pulls out instead. */
  readonly push?: number;
  /** Horizontal centre of interest for the vertical cut, 0 to 1. */
  readonly focus?: number;
  /** Crops in on part of the frame: scale, then centre x and y from 0 to 1. */
  readonly crop?: readonly [number, number, number];
  /** Frames over which the shot dissolves in over the one before it. */
  readonly blend?: number;
};

const ShotInner = ({ clip, start, look = "golden", push = 1.035, focus = 0.5, crop, blend = 0 }: Props) => {
  const frame = useCurrentFrame(), { durationInFrames } = useVideoConfig(), { width, window: view } = useFormat();
  const base = Math.max(width / 1920, view.height / 1080), zoom = base * (crop?.[0] ?? 1), w = 1920 * zoom, h = 1080 * zoom;
  const place = (size: number, room: number, at: number) => Math.min(0, Math.max(room - size, room / 2 - size * at));
  return (
    <AbsoluteFill style={{ top: view.top, height: view.height, overflow: "hidden", backgroundColor: "#0f0e0c", opacity: blend ? interpolate(frame, [0, blend], [0, 1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.sin) }) : 1 }}>
      <div style={{ position: "absolute", inset: 0, scale: interpolate(frame, [0, durationInFrames], push >= 1 ? [1, push] : [2 - push, 1], { easing: Easing.linear, extrapolateRight: "clamp" }) }}>
        <Video src={staticFile(`clips/${clip}.mp4`)} trimBefore={start} muted effects={[colorCorrection(LOOKS[look])]}
          style={{ position: "absolute", width: w, height: h, left: place(w, width, crop?.[1] ?? focus), top: place(h, view.height, crop?.[2] ?? 0.5) }} />
      </div>
    </AbsoluteFill>
  );
};

export const Shot = Interactive.create({ Component: ShotInner, layout: "absolute-fill" });
