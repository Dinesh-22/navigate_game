import { readFileSync } from "node:fs";
import { OBSWebSocket } from "obs-websocket-js";

const config = new URL("./.obs-config/obs-studio/plugin_config/obs-websocket/config.json", import.meta.url);

/** Connects to the isolated OBS and points one scene at the capture window. */
export async function connect() {
  const { server_password, server_port } = JSON.parse(readFileSync(config, "utf8"));
  const obs = new OBSWebSocket();
  await obs.connect(`ws://127.0.0.1:${server_port}`, server_password, { rpcVersion: 1 });
  return obs;
}

export async function setScene(obs, title, sink) {
  const { scenes } = await obs.call("GetSceneList");
  if (!scenes.some(s => s.sceneName === "Gameplay")) await obs.call("CreateScene", { sceneName: "Gameplay" });
  await obs.call("SetCurrentProgramScene", { sceneName: "Gameplay" });
  const { inputs } = await obs.call("GetInputList");
  // Drop every other audio source: nothing but the game may reach the recording.
  for (const i of inputs) await obs.call("RemoveInput", { inputName: i.inputName });
  await new Promise(r => setTimeout(r, 500));
  await obs.call("CreateInput", { sceneName: "Gameplay", inputName: "Game", inputKind: "xcomposite_input", inputSettings: { show_cursor: false } });
  const { propertyItems } = await obs.call("GetInputPropertiesListPropertyItems", { inputName: "Game", propertyName: "capture_window" });
  const matches = propertyItems.filter(i => i.itemName.includes(title)), found = matches[0];
  if (matches.length !== 1) throw new Error(`Expected exactly one window titled ${title}, found ${matches.length}`);
  await obs.call("SetInputSettings", { inputName: "Game", inputSettings: { capture_window: found.itemValue, show_cursor: false, include_border: false } });
  if (sink) await obs.call("CreateInput", { sceneName: "Gameplay", inputName: "Game audio", inputKind: "pulse_output_capture", inputSettings: { device_id: `${sink}.monitor` } });
  return found.itemName;
}

export async function record(obs, run) {
  await obs.call("StartRecord");
  for (let i = 0; i < 50 && !(await obs.call("GetRecordStatus")).outputActive; i++) await new Promise(r => setTimeout(r, 100));
  try { await run(); } finally {
    var { outputPath } = await obs.call("StopRecord");
    for (let i = 0; i < 100 && (await obs.call("GetRecordStatus")).outputActive; i++) await new Promise(r => setTimeout(r, 100));
  }
  return outputPath;
}
