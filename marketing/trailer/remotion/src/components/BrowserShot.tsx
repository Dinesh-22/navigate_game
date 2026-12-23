import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, interpolate, Interactive, staticFile, useCurrentFrame } from "remotion";
import { useFormat } from "../format";
import { AMBER, ASPHALT, DISPLAY, INK } from "../theme";

/** The real start menu, uncropped, inside a drawn browser frame. The frame is a graphic, the page is a recording. */
const BrowserShotInner = ({ clip, start }: { readonly clip: string; readonly start: number }) => {
  const frame = useCurrentFrame(), { vertical, width, window: view } = useFormat();
  const w = vertical ? width - 60 : 1430, h = w * 9 / 16, bar = vertical ? 74 : 58;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 40%, #3a2a1c, ${ASPHALT} 72%)` }}>
      <div style={{ position: "absolute", left: (width - w) / 2, top: vertical ? view.top + (view.height - h - bar) / 2 - 60 : 26, width: w, borderRadius: 16, overflow: "hidden", boxShadow: "0 30px 90px rgba(0,0,0,.6)", scale: interpolate(frame, [0, 16], [1.12, 1], { extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1), output: "perceptual-scale" }) }}>
        <div style={{ height: bar, backgroundColor: "#2a2620", display: "flex", alignItems: "center", gap: 12, padding: "0 22px" }}>
          {[0, 1, 2].map(i => <div key={i} style={{ width: 15, height: 15, borderRadius: 9, backgroundColor: i ? "#5a5247" : AMBER }} />)}
          <div style={{ marginLeft: 16, flex: 1, height: bar - 20, borderRadius: 30, backgroundColor: "#171511", color: INK, fontFamily: DISPLAY, fontWeight: 600, fontSize: vertical ? 36 : 28, lineHeight: `${bar - 22}px`, padding: "0 24px" }}>chennai-drive.vercel.app</div>
        </div>
        <Video src={staticFile(`clips/${clip}.mp4`)} trimBefore={start} muted style={{ display: "block", width: w, height: h }} />
      </div>
    </AbsoluteFill>
  );
};
export const BrowserShot = Interactive.create({ Component: BrowserShotInner, layout: "absolute-fill" });
