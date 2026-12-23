import { Composition } from "remotion";
import { Thumbnail } from "./Thumbnail";
import { DURATION, Trailer } from "./Trailer";
import { fonts } from "./theme";

void fonts;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Trailer" component={Trailer} durationInFrames={DURATION} fps={60} width={1920} height={1080} />
    <Composition id="TrailerVertical" component={Trailer} durationInFrames={DURATION} fps={60} width={1080} height={1920} />
    {/* One frame at 60 fps. A Still has its own frame rate, which would shift the clip trim. */}
    <Composition id="Thumbnail" component={Thumbnail} durationInFrames={1} fps={60} width={1920} height={1080} />
  </>
);
