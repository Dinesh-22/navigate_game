import { AbsoluteFill, Easing, interpolate, Interactive, staticFile, useCurrentFrame } from "remotion";
import { Video } from "@remotion/media";
import { useFormat } from "../format";
import { AMBER, ASPHALT, DISPLAY, INK, MUTED, TAMIL } from "../theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const, ease = Easing.bezier(0.16, 1, 0.3, 1);

const Rise = ({ at, children, style }: { readonly at: number; readonly children: React.ReactNode; readonly style: React.CSSProperties }) => {
  const frame = useCurrentFrame();
  return <div style={{ overflow: "hidden", ...style }}><div style={{ translate: `0 ${interpolate(frame, [at, at + 20], [105, 0], { ...clamp, easing: ease })}%` }}>{children}</div></div>;
};

const EndCardInner = () => {
  const frame = useCurrentFrame(), { vertical, width } = useFormat(), u = vertical ? 0.86 : 1, name = (vertical ? 330 : 270) * u;
  return (
    <AbsoluteFill style={{ backgroundColor: ASPHALT, alignItems: "center", justifyContent: "center" }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse ${vertical ? "90% 34%" : "62% 58%"} at 50% 46%, rgba(244,171,114,${interpolate(frame, [0, 14, 120], [0.55, 0.3, 0.17], clamp)}), rgba(15,14,12,0) 72%)` }} />
      <AbsoluteFill style={{ opacity: interpolate(frame, [0, 50, 240, 296], [0, 0.42, 0.42, 0], clamp) }}>
        <Video src={staticFile("clips/centralNight.mp4")} muted durationInFrames={299} style={{ position: "absolute", height: "100%", width: "auto", left: "50%", translate: vertical ? "-46% 0" : "-50% 0", filter: "blur(3px)" }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "linear-gradient(0deg, rgba(15,14,12,.95), rgba(15,14,12,.5) 45%, rgba(15,14,12,.72))" }} />
      <div style={{ position: "relative", marginTop: vertical ? -180 : -30, display: "flex", flexDirection: "column", alignItems: "center", fontFamily: DISPLAY, scale: interpolate(frame, [0, 360], [1, 1.03]) }}>
        <Rise at={6} style={{ marginBottom: 14 }}><div style={{ fontFamily: TAMIL, fontWeight: 700, fontSize: 46, lineHeight: 1.5, color: AMBER }}>சென்னை</div></Rise>
        <div style={{ display: "flex", flexDirection: vertical ? "column" : "row", alignItems: "center", gap: vertical ? 0 : 52, fontWeight: 800, fontSize: name, lineHeight: 0.92, letterSpacing: "0.004em" }}>
          <Rise at={0} style={{ height: name * 0.92, padding: "0 6px" }}><span style={{ color: INK }}>CHENNAI</span></Rise>
          <Rise at={4} style={{ height: name * 0.92, padding: "0 6px" }}><span style={{ color: AMBER }}>DRIVE</span></Rise>
        </div>
        <div style={{ height: 6, width: interpolate(frame, [26, 60], [0, vertical ? 720 : 1130], { ...clamp, easing: ease }), backgroundColor: AMBER, margin: "34px 0 26px", transform: "skewX(-40deg)" }} />
        <Rise at={56} style={{ padding: "0 8px" }}><div style={{ fontWeight: 800, fontSize: vertical ? 150 : 138, lineHeight: 1.02, letterSpacing: "0.05em", color: INK, whiteSpace: "nowrap" }}>V1 OUT NOW</div></Rise>
        <Rise at={90} style={{ marginTop: vertical ? 60 : 34 }}>
          <div style={{ fontWeight: 700, fontSize: vertical ? 72 : 86, lineHeight: 1.25, color: ASPHALT, backgroundColor: AMBER, padding: vertical ? "14px 34px 18px" : "8px 38px 13px", whiteSpace: "nowrap", letterSpacing: "0.01em" }}>https://chennai-drive.vercel.app/</div>
        </Rise>
        <div style={{ marginTop: vertical ? 34 : 20, fontWeight: 600, fontSize: vertical ? 56 : 50, lineHeight: 1.2, color: INK, opacity: interpolate(frame, [112, 134], [0, 1], clamp) }}>Play in your browser. Nothing to install.</div>
      </div>
      <div style={{ position: "absolute", bottom: vertical ? 330 : 34, width, textAlign: "center", fontFamily: DISPLAY, fontWeight: 600, fontSize: vertical ? 32 : 30, color: MUTED, textShadow: "0 1px 8px black", opacity: interpolate(frame, [110, 130], [0, 0.85], clamp) }}>Captured in game. Map data © OpenStreetMap contributors.</div>
      <AbsoluteFill style={{ backgroundColor: "black", opacity: interpolate(frame, [344, 359], [0, 1], clamp) }} />
    </AbsoluteFill>
  );
};
export const EndCard = Interactive.create({ Component: EndCardInner, layout: "absolute-fill" });
