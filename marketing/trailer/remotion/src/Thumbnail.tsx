import { AbsoluteFill } from "remotion";
import { Shot } from "./components/Shot";
import { AMBER, ASPHALT, DISPLAY, INK } from "./theme";

export const Thumbnail = () => (
  <AbsoluteFill style={{ backgroundColor: ASPHALT }}>
    <Shot name="Frame" clip="hero" start={60} push={1} crop={[1.3, 0.5, 0.56]} />
    <AbsoluteFill style={{ background: "linear-gradient(0deg, rgba(10,9,7,.9) 0%, rgba(10,9,7,.45) 32%, rgba(10,9,7,0) 50%)" }} />
    <div style={{ position: "absolute", left: 80, top: 64, fontFamily: DISPLAY, fontWeight: 800, fontSize: 120, lineHeight: 1, color: ASPHALT, backgroundColor: AMBER, padding: "10px 30px 18px", whiteSpace: "nowrap" }}>V1 OUT NOW</div>
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 40, textAlign: "center", fontFamily: DISPLAY, fontWeight: 800, fontSize: 310, lineHeight: 0.84, color: INK, whiteSpace: "nowrap" }}>CHENNAI <span style={{ color: AMBER }}>DRIVE</span></div>
  </AbsoluteFill>
);
