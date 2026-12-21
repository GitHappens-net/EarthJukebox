/** Synthesised instruments. Each call schedules one note and cleans up after itself. */

export type Voice = {
  context: BaseAudioContext;
  output: AudioNode;
  time: number;
  frequency: number;
  duration: number;
  velocity: number;
  /** 0 dark .. 1 bright, follows the data value. */
  brightness: number;
};

export const noteToFrequency = (note: number): number => 440 * 2 ** ((note - 69) / 12);

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

export function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  let buffer = noiseCache.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    noiseCache.set(context, buffer);
  }
  return buffer;
}

/** Attack, hold, release envelope. Returns when the sound has fully ended. */
function envelope(voice: Voice, gain: AudioParam, peak: number, attack: number, release: number, sustain = 1): number {
  const { time, duration } = voice;
  const rise = Math.min(attack, duration * 0.6);
  const end = time + Math.max(duration, rise + 0.02);
  gain.setValueAtTime(0, time);
  gain.linearRampToValueAtTime(peak, time + rise);
  gain.setTargetAtTime(peak * sustain, time + rise, 0.18);
  gain.setTargetAtTime(0, end, release / 4);
  return end + release * 1.6;
}

/** Fast attack, natural decay. */
function pluckEnvelope(voice: Voice, gain: AudioParam, peak: number, decay: number): number {
  gain.setValueAtTime(0, voice.time);
  gain.linearRampToValueAtTime(peak, voice.time + 0.004);
  gain.setTargetAtTime(0, voice.time + 0.004, decay / 4);
  return voice.time + decay * 1.8;
}

function oscillator(voice: Voice, type: OscillatorType, ratio: number, cents: number, level: number, to: AudioNode, end: number, pan = 0): OscillatorNode {
  const node = voice.context.createOscillator();
  const gain = voice.context.createGain();
  node.type = type;
  node.frequency.value = voice.frequency * ratio;
  node.detune.value = cents;
  gain.gain.value = level;
  if (pan) {
    const place = voice.context.createStereoPanner();
    place.pan.value = pan;
    node.connect(gain).connect(place).connect(to);
  } else {
    node.connect(gain).connect(to);
  }
  node.start(voice.time);
  node.stop(end);
  return node;
}

function vibrato(voice: Voice, nodes: OscillatorNode[], rate: number, cents: number, delay: number, end: number): void {
  const lfo = voice.context.createOscillator();
  const depth = voice.context.createGain();
  lfo.frequency.value = rate;
  depth.gain.setValueAtTime(0, voice.time);
  depth.gain.setTargetAtTime(cents, voice.time + delay, 0.25);
  lfo.connect(depth);
  nodes.forEach((node) => depth.connect(node.detune));
  lfo.start(voice.time);
  lfo.stop(end);
}

function filtered(voice: Voice, cutoff: number, q = 0.6): [filter: BiquadFilterNode, amp: GainNode] {
  const filter = voice.context.createBiquadFilter();
  const amp = voice.context.createGain();
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  filter.Q.value = q;
  amp.gain.value = 0;
  filter.connect(amp).connect(voice.output);
  return [filter, amp];
}

// Electronic ------------------------------------------------------------------------------------

export function synthPad(voice: Voice): void {
  const [filter, amp] = filtered(voice, 650 + voice.brightness * 1700);
  const end = envelope(voice, amp.gain, 0.085 * voice.velocity, 0.12, 0.5);
  oscillator(voice, "sawtooth", 1, -8, 0.6, filter, end, -0.8);
  oscillator(voice, "sawtooth", 1, 7, 0.6, filter, end, 0.8);
  oscillator(voice, "triangle", 1, 0, 0.5, filter, end);
}

export function synthBass(voice: Voice): void {
  const [filter, amp] = filtered(voice, 420, 1.2);
  filter.frequency.setValueAtTime(1300, voice.time);
  filter.frequency.setTargetAtTime(420, voice.time, 0.09);
  const end = envelope(voice, amp.gain, 0.3 * voice.velocity, 0.008, 0.12, 0.8);
  oscillator(voice, "sawtooth", 1, 0, 0.6, filter, end);
  oscillator(voice, "sine", 1, 0, 0.45, filter, end);
}

export function synthLead(voice: Voice): void {
  const cutoff = 1200 + voice.brightness * 2800;
  const [filter, amp] = filtered(voice, cutoff, 1.5);
  filter.frequency.setValueAtTime(cutoff * 1.6, voice.time);
  filter.frequency.setTargetAtTime(cutoff, voice.time, 0.12);
  const end = envelope(voice, amp.gain, 0.15 * voice.velocity, 0.01, 0.22, 0.7);
  const nodes = [
    oscillator(voice, "square", 1, 0, 0.4, filter, end),
    oscillator(voice, "sawtooth", 1, 6, 0.35, filter, end),
    oscillator(voice, "sine", 1, 0, 0.4, filter, end),
  ];
  vibrato(voice, nodes, 5.2, 7, 0.25, end);
}

export function synthPluck(voice: Voice): void {
  const [filter, amp] = filtered(voice, 1800, 1);
  filter.frequency.setValueAtTime(3200, voice.time);
  filter.frequency.setTargetAtTime(900, voice.time, 0.06);
  const end = pluckEnvelope(voice, amp.gain, 0.09 * voice.velocity, 0.35);
  oscillator(voice, "triangle", 1, 0, 0.8, filter, end);
  oscillator(voice, "sawtooth", 1, 4, 0.25, filter, end);
}

// Ambient ---------------------------------------------------------------------------------------

export function warmPad(voice: Voice): void {
  const [filter, amp] = filtered(voice, 700 + voice.brightness * 1100);
  const end = envelope(voice, amp.gain, 0.1 * voice.velocity, 1.6, 2.4);
  oscillator(voice, "triangle", 1, -5, 0.6, filter, end, -0.8);
  oscillator(voice, "triangle", 1, 5, 0.6, filter, end, 0.8);
  oscillator(voice, "sine", 2, 3, 0.16, filter, end);
  oscillator(voice, "sawtooth", 1, 0, 0.1, filter, end);
}

export function softBass(voice: Voice): void {
  const [filter, amp] = filtered(voice, 480);
  const end = envelope(voice, amp.gain, 0.24 * voice.velocity, 0.5, 1.2);
  oscillator(voice, "sine", 1, 0, 0.9, filter, end);
  oscillator(voice, "triangle", 2, 0, 0.3, filter, end);
}

/** Two-operator FM bell: a sine whose overtones fade faster than its body. */
export function bell(voice: Voice): void {
  const { context, time, frequency, brightness, velocity } = voice;
  const amp = context.createGain();
  amp.connect(voice.output);
  const end = pluckEnvelope(voice, amp.gain, 0.2 * velocity, Math.max(2.4, voice.duration * 1.5));
  const body = oscillator(voice, "sine", 1, 0, 1, amp, end);
  oscillator(voice, "sine", 2.001, 0, 0.14, amp, end);
  const modulator = context.createOscillator();
  const index = context.createGain();
  modulator.frequency.value = frequency * 3;
  index.gain.setValueAtTime(frequency * (0.5 + brightness * 1.1), time);
  index.gain.setTargetAtTime(0, time, 0.22);
  modulator.connect(index).connect(body.frequency);
  modulator.start(time);
  modulator.stop(end);
}

// Orchestral ------------------------------------------------------------------------------------

export function strings(voice: Voice): void {
  const [filter, amp] = filtered(voice, 1100 + voice.brightness * 1300);
  const end = envelope(voice, amp.gain, 0.085 * voice.velocity, 0.38, 0.7);
  const nodes = [-9, 4, -3, 10].map((cents, index) =>
    oscillator(voice, "sawtooth", 1, cents, 0.32, filter, end, -0.9 + index * 0.6));
  vibrato(voice, nodes, 5.1 + Math.random() * 0.5, 5, 0.3, end);
}

export function lowStrings(voice: Voice): void {
  const [filter, amp] = filtered(voice, 620);
  const end = envelope(voice, amp.gain, 0.21 * voice.velocity, 0.12, 0.4, 0.85);
  oscillator(voice, "sawtooth", 1, -5, 0.4, filter, end);
  oscillator(voice, "sawtooth", 1, 5, 0.4, filter, end);
  oscillator(voice, "sine", 1, 0, 0.4, filter, end);
}

export function flute(voice: Voice): void {
  const { context, time, frequency, velocity } = voice;
  const [filter, amp] = filtered(voice, 2200 + voice.brightness * 2600);
  const end = envelope(voice, amp.gain, 0.19 * velocity, 0.06, 0.28, 0.85);
  const nodes = [
    oscillator(voice, "sine", 1, 0, 0.8, filter, end),
    oscillator(voice, "sine", 2, 0, 0.2, filter, end),
    oscillator(voice, "sine", 3, 0, 0.09, filter, end),
    oscillator(voice, "triangle", 1, 3, 0.16, filter, end),
  ];
  vibrato(voice, nodes, 5, 9, 0.22, end);
  const breath = context.createBufferSource();
  const band = context.createBiquadFilter();
  const level = context.createGain();
  breath.buffer = noiseBuffer(context);
  breath.loop = true;
  band.type = "bandpass";
  band.frequency.value = Math.min(frequency * 2, 6000);
  band.Q.value = 2;
  level.gain.setValueAtTime(0.16, time);
  level.gain.setTargetAtTime(0.03, time, 0.05);
  breath.connect(band).connect(level).connect(filter);
  breath.start(time);
  breath.stop(end);
}

const harpCache = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();

/** Plucked string (Karplus-Strong), rendered once per pitch. */
function harpBuffer(context: BaseAudioContext, frequency: number): AudioBuffer {
  let notes = harpCache.get(context);
  if (!notes) harpCache.set(context, (notes = new Map()));
  let buffer = notes.get(frequency);
  if (!buffer) {
    const rate = context.sampleRate;
    buffer = context.createBuffer(1, Math.floor(rate * 1.8), rate);
    const data = buffer.getChannelData(0);
    const period = rate / frequency - 0.5;
    const whole = Math.floor(period);
    const part = period - whole;
    let smooth = 0;
    for (let index = 0; index <= whole; index += 1) {
      smooth += 0.35 * (Math.random() * 2 - 1 - smooth);
      data[index] = smooth;
    }
    for (let index = whole + 2; index < data.length; index += 1) {
      const near = data[index - whole] * (1 - part) + data[index - whole - 1] * part;
      const far = data[index - whole - 1] * (1 - part) + data[index - whole - 2] * part;
      data[index] = 0.4985 * (near + far);
    }
    // The burst can start off-centre; a gentle high-pass keeps the speaker cone centred.
    let peak = 0;
    let last = 0;
    let out = 0;
    for (let index = 0; index < data.length; index += 1) {
      const input = data[index];
      out = 0.995 * (out + input - last);
      last = input;
      data[index] = out;
      peak = Math.max(peak, Math.abs(out));
    }
    for (let index = 0; index < data.length; index += 1) data[index] /= peak || 1;
    notes.set(frequency, buffer);
  }
  return buffer;
}

export function harp(voice: Voice): void {
  const source = voice.context.createBufferSource();
  const amp = voice.context.createGain();
  source.buffer = harpBuffer(voice.context, voice.frequency);
  amp.gain.setValueAtTime(0.22 * voice.velocity, voice.time);
  amp.gain.setTargetAtTime(0, voice.time + 0.9, 0.25);
  source.connect(amp).connect(voice.output);
  source.start(voice.time);
}

// Percussion ------------------------------------------------------------------------------------

export function kick(voice: Voice): void {
  const amp = voice.context.createGain();
  amp.connect(voice.output);
  const end = pluckEnvelope(voice, amp.gain, 0.55 * voice.velocity, 0.34);
  const node = voice.context.createOscillator();
  node.frequency.setValueAtTime(150, voice.time);
  node.frequency.exponentialRampToValueAtTime(48, voice.time + 0.09);
  node.connect(amp);
  node.start(voice.time);
  node.stop(end);
}

export function timpani(voice: Voice): void {
  const amp = voice.context.createGain();
  amp.connect(voice.output);
  const end = pluckEnvelope(voice, amp.gain, 0.32 * voice.velocity, 1.3);
  const node = oscillator(voice, "sine", 1, 0, 0.9, amp, end);
  node.detune.setValueAtTime(180, voice.time);
  node.detune.setTargetAtTime(0, voice.time, 0.03);
  oscillator(voice, "sine", 1.5, 0, 0.3, amp, end);
}

function noiseHit(voice: Voice, type: BiquadFilterType, frequency: number, level: number, decay: number, delay = 0): void {
  const { context } = voice;
  const time = voice.time + delay;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const amp = context.createGain();
  source.buffer = noiseBuffer(context);
  filter.type = type;
  filter.frequency.value = frequency;
  amp.gain.setValueAtTime(level * voice.velocity, time);
  amp.gain.setTargetAtTime(0, time + 0.002, decay / 4);
  source.connect(filter).connect(amp).connect(voice.output);
  source.start(time, Math.random() * 0.5, decay * 2);
}

export const hat = (voice: Voice): void => noiseHit(voice, "highpass", 8000, 0.42, 0.06);
export const openHat = (voice: Voice): void => noiseHit(voice, "highpass", 7000, 0.34, 0.28);
export function clap(voice: Voice): void {
  [0, 0.011, 0.022].forEach((delay) => noiseHit(voice, "bandpass", 1700, 0.42, 0.05, delay));
  noiseHit(voice, "bandpass", 1700, 0.42, 0.18, 0.03);
}
