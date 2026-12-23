import { AbsoluteFill, interpolate, Interactive, useCurrentFrame } from "remotion";

/** A short warm exposure lift on a musical impact. */
const FlashInner = ({ strength = 0.5 }: { readonly strength?: number }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ backgroundColor: "#ffe3c2", mixBlendMode: "screen", opacity: interpolate(frame, [0, 9], [strength, 0], { extrapolateRight: "clamp" }) }} />;
};
export const Flash = Interactive.create({ Component: FlashInner, layout: "absolute-fill" });
