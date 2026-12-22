import { mrt, normalView, output, pass, screenUV, builtinAOContext } from "three/tsl";
import { RenderPipeline, type PerspectiveCamera, type Scene, type WebGPURenderer } from "three/webgpu";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";

export type Quality = "low" | "standard" | "high" | "film";
/** scale: internal resolution. reach/detail: streamed and fully detailed tile rings. */
export const QUALITY = {
  low: { scale: 0.7, shadow: 1024, radius: 55, reach: 1, detail: 0, bloom: false, ao: false },
  standard: { scale: 0.85, shadow: 2048, radius: 70, reach: 1, detail: 1, bloom: false, ao: false },
  high: { scale: 1, shadow: 2048, radius: 85, reach: 2, detail: 1, bloom: true, ao: false },
  film: { scale: 1.25, shadow: 4096, radius: 120, reach: 2, detail: 1, bloom: true, ao: true },
} as const;

/** Builds the post chain for a preset, or undefined when the direct path is enough. */
export function createPipeline(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, quality: Quality) {
  const preset = QUALITY[quality];
  if (!preset.bloom && !preset.ao) return;
  const main = pass(scene, camera, { samples: 4 }), owned: { dispose(): void }[] = [main];
  main.setMRT(mrt({ output }));
  if (preset.ao) {
    const pre = pass(scene, camera, { samples: 0 });
    pre.transparent = false;
    pre.setMRT(mrt({ output: normalView }));
    const occlusion = ao(pre.getTextureNode("depth"), pre.getTextureNode(), camera);
    occlusion.resolutionScale = 0.5;
    occlusion.radius.value = 0.9;
    main.contextNode = builtinAOContext(occlusion.getTextureNode().sample(screenUV).r);
    owned.push(pre, occlusion);
  }
  const color = main.getTextureNode("output"), glow = bloom(color, 0.16, 0.45, 1);
  owned.push(glow);
  const pipeline = new RenderPipeline(renderer);
  pipeline.outputNode = color.add(glow);
  return { render: () => pipeline.render(), dispose() { for (const item of owned) item.dispose(); pipeline.dispose(); } };
}
