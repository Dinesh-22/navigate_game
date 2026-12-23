import { AbsoluteFill, Interactive } from "remotion";
import { useFormat } from "../format";
import { AMBER, DISPLAY, INK } from "../theme";

/** Quiet brand line in the vertical cut, above the area phone apps cover. */
const SignatureInner = () => {
  const { vertical } = useFormat();
  if (!vertical) return null;
  return <AbsoluteFill><div style={{ position: "absolute", top: 46, left: 62, display: "flex", alignItems: "center", gap: 18, fontFamily: DISPLAY, fontWeight: 800, fontSize: 44, color: INK }}>
    <div style={{ width: 34, height: 34, backgroundColor: AMBER, transform: "skewX(-18deg)", clipPath: "polygon(0 0, 40% 0, 40% 55%, 58% 55%, 58% 0, 100% 0, 100% 100%, 0 100%)" }} />CHENNAI DRIVE</div></AbsoluteFill>;
};
export const Signature = Interactive.create({ Component: SignatureInner, layout: "absolute-fill" });
