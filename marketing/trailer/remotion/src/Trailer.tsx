import { Audio } from "@remotion/media";
import { AbsoluteFill, interpolate, staticFile, Track } from "remotion";
import { EndCard } from "./components/EndCard";
import { Flash } from "./components/Flash";
import { Shot } from "./components/Shot";
import { Signature } from "./components/Signature";
import { Title } from "./components/Title";
import { ASPHALT } from "./theme";

// 120 BPM at 60 fps: a beat is 30 frames, a bar is 120. Every blend is centred on a beat (audio/beat-map/beat-map.json).
export const DURATION = 2400;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const Trailer = () => (
  <AbsoluteFill style={{ backgroundColor: ASPHALT }}>
    <Track name="Picture">
      {/* Opening */}
      <Shot name="Red GT on the Marina" clip="hookOrbit" start={8} from={0} durationInFrames={252} />
      {/* 4 s: places people know */}
      <Shot name="Chennai Central" clip="central" start={20} from={228} durationInFrames={264} focus={0.46} blend={24} />
      <Shot name="Egmore Station" clip="egmore" start={150} from={468} durationInFrames={264} look="day" focus={0.36} blend={24} />
      {/* 12 s: driving, HUD on */}
      <Shot name="Muscle car" clip="weave" start={18} from={708} durationInFrames={264} look="day" blend={24} />
      {/* 16 s: the drop. Search for a place */}
      <Shot name="City map" clip="mapSlow" start={0} from={948} durationInFrames={264} look="interface" crop={[1.75, 0.145, 0.26]} push={1.02} blend={24} />
      {/* 20 s: vehicles, 1.5 s each, framed alike so they melt into each other */}
      <Shot name="Muscle car" clip="vehiclesSlow" start={12} from={1188} durationInFrames={114} crop={[1.3, 0.5, 0.62]} push={1} blend={24} />
      <Shot name="Superbike" clip="vehiclesSlow" start={164} from={1278} durationInFrames={114} crop={[1.3, 0.5, 0.62]} push={1} blend={24} />
      <Shot name="Bicycle" clip="vehiclesSlow" start={448} from={1368} durationInFrames={114} crop={[1.3, 0.5, 0.62]} push={1} blend={24} />
      <Shot name="Auto" clip="vehiclesSlow" start={592} from={1458} durationInFrames={114} crop={[1.3, 0.5, 0.62]} push={1} blend={24} />
      {/* 26 s: time of day */}
      <Shot name="Early morning" clip="daynightSlow" start={16} from={1548} durationInFrames={104} look="day" push={1} blend={24} />
      <Shot name="Golden hour" clip="daynightSlow" start={304} from={1628} durationInFrames={104} push={1} blend={24} />
      <Shot name="Night" clip="daynightSlow" start={446} from={1708} durationInFrames={104} look="night" push={1} blend={24} />
      {/* 30 s: closing pair */}
      <Shot name="Night run" clip="nightRide" start={0} from={1788} durationInFrames={144} look="night" focus={0.55} blend={24} />
      {/* 32 s: the band drops out. Hero shot */}
      <Shot name="Hero" clip="hero" start={0} from={1908} durationInFrames={132} push={1.06} focus={0.52} blend={24} />
    </Track>
    <Flash name="Opening hit" from={0} durationInFrames={10} strength={0.35} />
    <Track name="Titles">
      <Title name="Chennai" from={14} durationInFrames={102} lines={["CHENNAI."]} size={300} />
      <Title name="Like never before" from={122} durationInFrames={112} lines={["LIKE NEVER", "BEFORE."]} size={210} accent={1} />
      <Title name="A city you know" from={256} durationInFrames={210} lines={["A CITY YOU KNOW."]} size={200} />
      <Title name="A new way to explore" from={496} durationInFrames={210} lines={["A NEW WAY", "TO EXPLORE."]} size={200} accent={1} />
      <Title name="Take the wheel" from={736} durationInFrames={210} lines={["TAKE", "THE WHEEL."]} size={230} accent={1} top />
      <Title name="Feature: map" from={976} durationInFrames={212} lines={["REAL CHENNAI", "STREETS."]} note="Search 14,000+ places and go straight there" size={190} />
      <Title name="Feature: vehicles" from={1216} durationInFrames={332} lines={["TEN MACHINES."]} note="Cars, bikes, a bicycle and an auto" size={190} top />
      <Title name="Feature: time of day" from={1576} durationInFrames={212} lines={["DAWN TO NIGHT."]} note="Change the light as you drive" size={190} top />
      <Title name="Your city" from={1812} durationInFrames={102} lines={["YOUR CITY."]} size={270} />
      <Title name="Your drive" from={1930} durationInFrames={102} lines={["YOUR DRIVE."]} size={270} accent={0} />
    </Track>
    <Signature name="Brand line" from={0} durationInFrames={2040} />
    <EndCard name="Launch reveal" from={2040} durationInFrames={360} />

    <Audio name="Theme" src={staticFile("audio/theme.wav")} volume={0.9} />
    <Track name="Engines, recorded in game">
      <Audio name="GT, opening" src={staticFile("audio/engine-gt.wav")} trimBefore={60} from={0} durationInFrames={240} volume={f => interpolate(f, [0, 24, 210, 239], [0, 2.2, 2.2, 0], clamp)} />
      <Audio name="Muscle car" src={staticFile("audio/engine-v8.wav")} trimBefore={40} from={708} durationInFrames={250} volume={f => interpolate(f, [0, 24, 220, 249], [0, 1.3, 1.3, 0], clamp)} />
      <Audio name="Muscle car, garage" src={staticFile("audio/engine-v8.wav")} trimBefore={60} from={1195} durationInFrames={100} volume={f => interpolate(f, [0, 24, 70, 99], [0, 0.9, 0.9, 0], clamp)} />
      <Audio name="Superbike" src={staticFile("audio/engine-bike.wav")} trimBefore={60} from={1280} durationInFrames={110} volume={f => interpolate(f, [0, 24, 80, 109], [0, 0.9, 0.9, 0], clamp)} />
      <Audio name="Hero" src={staticFile("audio/engine-v8.wav")} trimBefore={40} from={1915} durationInFrames={125} volume={f => interpolate(f, [0, 24, 95, 124], [0, 1.4, 1.4, 0], clamp)} />
    </Track>
    <Audio name="Auto horn, recorded in game" src={staticFile("audio/horn-auto.wav")} trimBefore={54} from={1488} durationInFrames={36} volume={0.7} />
    <Audio name="Surf" src={staticFile("audio/surf.wav")} from={1905} durationInFrames={150} volume={f => interpolate(f, [0, 30, 120, 149], [0, 0.16, 0.16, 0], clamp)} />
    <Audio name="Opening impact" src={staticFile("audio/impact.wav")} volume={0.35} />
    <Audio name="Whoosh to the city" src={staticFile("audio/whoosh.wav")} from={220} volume={0.16} />
    <Audio name="Whoosh to the wheel" src={staticFile("audio/whoosh.wav")} from={700} volume={0.16} />
    <Audio name="Drop impact" src={staticFile("audio/impact.wav")} from={960} volume={0.24} />
    <Audio name="Riser to the reveal" src={staticFile("audio/riser.wav")} from={1922} volume={0.3} />
    <Audio name="Reveal impact" src={staticFile("audio/impact-final.wav")} from={2040} durationInFrames={300} volume={0.5} />
  </AbsoluteFill>
);
