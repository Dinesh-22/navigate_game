import { AbsoluteFill, Easing, interpolate, Interactive, useCurrentFrame, useVideoConfig } from "remotion";
import { useFormat } from "../format";
import { AMBER, DISPLAY, INK } from "../theme";

type Props = { readonly lines: readonly string[]; readonly note?: string; readonly size?: number; readonly accent?: number;
  /** Landscape only: sets the title in the sky so it never covers the vehicle. */
  readonly top?: boolean };
// Landscape runs the phrase on one line so it never covers the car. Vertical stacks it.

/** Lines rise out of a mask behind a slanted amber bar, the same slant as the game's brand mark. */
const TitleInner = ({ lines, note, size = 190, accent, top = false }: Props) => {
  const frame = useCurrentFrame(), { durationInFrames } = useVideoConfig(), { vertical, window: view } = useFormat();
  const ease = Easing.bezier(0.16, 1, 0.3, 1), out = interpolate(frame, [durationInFrames - 16, durationInFrames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) });
  const px = vertical ? Math.min(size, 850 / Math.max(...lines.map(l => l.length)) / 0.45) : Math.min(size, 1700 / lines.join(" ").length / 0.47), rows = vertical ? lines.map((text, i) => [{ text, i }]) : [lines.map((text, i) => ({ text, i }))];
  return (
    <AbsoluteFill>
      {!vertical && <AbsoluteFill style={{ opacity: interpolate(frame, [0, 24], [0, 1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.sin) }) * (1 - out), background: `linear-gradient(${top ? 180 : 0}deg, rgba(10,9,7,.72) 0%, rgba(10,9,7,.36) 24%, rgba(10,9,7,0) 52%)` }} />}
      <div style={{ position: "absolute", left: vertical ? 62 : 96, ...(vertical ? { top: view.top + view.height - px * 0.5 } : top ? { top: 84 } : { bottom: 78 }), display: "flex", gap: vertical ? 34 : 46 }}>
        <div style={{ width: vertical ? 14 : 16, backgroundColor: AMBER, rotate: "0deg", transform: "skewX(-9deg)", transformOrigin: "top", scale: `1 ${interpolate(frame, [0, 22], [0, 1], { extrapolateRight: "clamp", easing: ease }) * (1 - out)}` }} />
        <div>
          {rows.map((row, i) => (
            <div key={i} style={{ overflow: "hidden", height: px * 0.94, paddingRight: 20 }}>
              <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: px, lineHeight: `${px * 0.94}px`, whiteSpace: "nowrap", textShadow: "0 3px 26px rgba(0,0,0,.45)",
                letterSpacing: `${interpolate(frame, [0, durationInFrames], [0.004, 0.018])}em`,
                translate: `0 ${interpolate(frame, [4 + i * 8, 32 + i * 8], [104, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease }) - out * 104}%` }}>{row.map(part => <span key={part.i} style={{ color: part.i === accent ? AMBER : INK }}>{part.text}{row.length > part.i + 1 ? " " : ""}</span>)}</div>
            </div>
          ))}
          {note && <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: vertical ? 58 : 60, lineHeight: 1.2, marginTop: 8, color: INK, textShadow: "0 2px 16px rgba(0,0,0,.6)", opacity: interpolate(frame, [24, 44], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) * (1 - out) }}>{note}</div>}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Title = Interactive.create({ Component: TitleInner, layout: "absolute-fill" });
