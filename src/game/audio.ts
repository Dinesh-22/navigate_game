import type { Machine } from "./garage";

/** Synthesised engine, wind and horn. The context starts on the first drive, inside a user gesture. */
export function createAudio() {
  let context: AudioContext | undefined, master: GainNode, engine: GainNode, tone: BiquadFilterNode, wind: GainNode, low: OscillatorNode, high: OscillatorNode;
  let sound: Machine["sound"] = "petrol", muted = false, gear = 0;
  const level = () => { if (context) master.gain.setTargetAtTime(muted ? 0 : 0.5, context.currentTime, 0.05); };
  function start() {
    if (context) { void context.resume(); return; }
    context = new AudioContext();
    master = context.createGain(); master.gain.value = 0; master.connect(context.destination);
    engine = context.createGain(); engine.gain.value = 0; tone = context.createBiquadFilter(); tone.type = "lowpass";
    tone.connect(engine).connect(master);
    low = context.createOscillator(); high = context.createOscillator();
    low.type = "sawtooth"; high.type = "square";
    const soft = context.createGain(); soft.gain.value = 0.32;
    low.connect(tone); high.connect(soft).connect(tone); low.start(); high.start();
    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource(), band = context.createBiquadFilter();
    source.buffer = noise; source.loop = true; band.type = "bandpass"; band.frequency.value = 420; band.Q.value = 0.5;
    wind = context.createGain(); wind.gain.value = 0;
    source.connect(band).connect(wind).connect(master); source.start();
    level();
  }
  function ping(frequency: number, at: number, length: number, gain: number, type: OscillatorType) {
    const osc = context!.createOscillator(), amp = context!.createGain(), t = context!.currentTime + at;
    osc.type = type; osc.frequency.value = frequency;
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(gain, t + 0.012);
    if (type === "sine") amp.gain.exponentialRampToValueAtTime(0.0008, t + length);
    else { amp.gain.setValueAtTime(gain, t + length - 0.04); amp.gain.linearRampToValueAtTime(0, t + length); }
    osc.connect(amp).connect(master); osc.start(t); osc.stop(t + length + 0.02);
  }
  return {
    start,
    setSound(value: Machine["sound"]) { sound = value; },
    toggleMute() { muted = !muted; level(); return muted; },
    horn() {
      if (!context) return;
      if (sound === "pedal") for (const at of [0, 0.16]) { ping(2350, at, 0.7, 0.16, "sine"); ping(3920, at, 0.45, 0.07, "sine"); }
      else for (const f of [410, 515]) ping(f, 0, 0.38, 0.07, "square");
    },
    update(speed: number, top: number, throttle: number) {
      if (!context) return;
      const t = context.currentTime, v = Math.abs(speed), ratio = Math.min(1.2, v / top);
      const position = ratio * 5;
      // Gears overlap slightly so the note does not flutter around a shift point.
      if (position > gear + 1.05) gear = Math.min(4, gear + 1); else if (position < gear - 0.15) gear = Math.max(0, gear - 1);
      const revs = sound === "electric" ? ratio : 0.22 + 0.78 * Math.min(1, (position - gear + 0.25) / 1.3);
      const base = sound === "twin" ? 34 + revs * 74 : sound === "electric" ? 90 + revs * 620 : 52 + revs * 150;
      low.frequency.setTargetAtTime(base, t, 0.05); high.frequency.setTargetAtTime(base * (sound === "twin" ? 1.5 : 2.01), t, 0.05);
      tone.frequency.setTargetAtTime(220 + revs * 900 + Math.max(0, throttle) * 700, t, 0.08);
      const loud = sound === "pedal" ? 0 : sound === "electric" ? 0.018 + ratio * 0.02 : 0.05 + Math.max(0, throttle) * 0.05;
      engine.gain.setTargetAtTime(loud, t, 0.09);
      wind.gain.setTargetAtTime(Math.min(0.22, (v / 45) ** 2 * 0.22), t, 0.2);
    },
    quiet() { if (context) { engine.gain.setTargetAtTime(0, context.currentTime, 0.08); wind.gain.setTargetAtTime(0, context.currentTime, 0.08); } },
    dispose() { void context?.close(); context = undefined; },
  };
}
