import * as play from "./instruments";
import {
  activityTier, chordIndexAt, melodyNote, planStep, STEPS_PER_BAR, STYLES,
  type NoteEvent, type Part, type Reading, type Style, type StyleId,
} from "./music";

type Instrument = (voice: play.Voice) => void;
type Bus = "pad" | "bass" | "melody" | "arp" | "drums";
type Mix = { gain: number; reverb: number; echo?: number };

type Sound = {
  instruments: Partial<Record<Part, Instrument>>;
  mix: Record<Bus, Mix>;
  /** Evens out loudness between styles. */
  level: number;
  reverbSeconds: number;
  /** How far the kick pushes the pad down. */
  pump: number;
};

const SOUNDS: Record<StyleId, Sound> = {
  electronic: {
    instruments: {
      pad: play.synthPad, bass: play.synthBass, melody: play.synthLead, arp: play.synthPluck,
      kick: play.kick, clap: play.clap, hat: play.hat, openHat: play.openHat,
    },
    mix: {
      pad: { gain: 1.5, reverb: 0.3 }, bass: { gain: 0.5, reverb: 0 },
      melody: { gain: 1.15, reverb: 0.25, echo: 0.28 }, arp: { gain: 0.8, reverb: 0.3, echo: 0.3 },
      drums: { gain: 0.62, reverb: 0.06 },
    },
    level: 0.85,
    reverbSeconds: 1.8,
    pump: 0.5,
  },
  ambient: {
    instruments: { pad: play.warmPad, bass: play.softBass, melody: play.bell, arp: play.bell },
    mix: {
      pad: { gain: 1.35, reverb: 0.55 }, bass: { gain: 0.5, reverb: 0.1 },
      melody: { gain: 0.75, reverb: 0.6, echo: 0.25 }, arp: { gain: 0.25, reverb: 0.8, echo: 0.25 },
      drums: { gain: 0, reverb: 0 },
    },
    level: 0.82,
    reverbSeconds: 4.5,
    pump: 0,
  },
  orchestral: {
    instruments: {
      pad: play.strings, bass: play.lowStrings, melody: play.flute, arp: play.harp, timpani: play.timpani,
    },
    mix: {
      pad: { gain: 1.45, reverb: 0.45 }, bass: { gain: 0.8, reverb: 0.2 },
      melody: { gain: 0.85, reverb: 0.4 }, arp: { gain: 0.85, reverb: 0.45 }, drums: { gain: 0.8, reverb: 0.35 },
    },
    level: 1,
    reverbSeconds: 2.6,
    pump: 0,
  },
};

const BUS_OF: Record<Part, Bus> = {
  pad: "pad", bass: "bass", melody: "melody", arp: "arp",
  kick: "drums", clap: "drums", hat: "drums", openHat: "drums", timpani: "drums",
};

function reverbImpulse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let smooth = 0;
    for (let index = 0; index < length; index += 1) {
      const age = index / length;
      // The tail gets darker as it fades, like a real room.
      smooth += (0.75 - 0.6 * age) * (Math.random() * 2 - 1 - smooth);
      data[index] = smooth * Math.exp(-6 * age);
    }
  }
  return buffer;
}

/** The mixer for one style: a bus per part, reverb and echo. */
class Rack {
  readonly style: Style;
  private readonly sound: Sound;
  private readonly output: GainNode;
  private readonly buses: Record<Bus, GainNode>;
  private readonly melodyPan: StereoPannerNode;

  constructor(private readonly context: BaseAudioContext, id: StyleId, destination: AudioNode) {
    this.style = STYLES[id];
    this.sound = SOUNDS[id];
    this.output = context.createGain();
    this.output.gain.value = this.sound.level;
    this.output.connect(destination);

    const reverb = context.createConvolver();
    reverb.buffer = reverbImpulse(context, this.sound.reverbSeconds);
    reverb.connect(this.output);

    const echo = context.createDelay(2);
    const feedback = context.createGain();
    const echoTone = context.createBiquadFilter();
    echo.delayTime.value = this.stepSeconds * 3;
    feedback.gain.value = 0.35;
    echoTone.type = "lowpass";
    echoTone.frequency.value = 2400;
    echo.connect(echoTone).connect(feedback).connect(echo);
    echoTone.connect(this.output);
    echoTone.connect(reverb);

    this.melodyPan = context.createStereoPanner();
    this.melodyPan.connect(this.output);

    const bus = (name: Bus): GainNode => {
      const mix = this.sound.mix[name];
      const node = context.createGain();
      node.gain.value = mix.gain;
      node.connect(name === "melody" ? this.melodyPan : this.output);
      for (const [amount, effect] of [[mix.reverb, reverb], [mix.echo ?? 0, echo]] as const) {
        if (!amount) continue;
        const send = context.createGain();
        send.gain.value = amount;
        node.connect(send).connect(effect);
      }
      return node;
    };
    this.buses = { pad: bus("pad"), bass: bus("bass"), melody: bus("melody"), arp: bus("arp"), drums: bus("drums") };
  }

  get stepSeconds(): number {
    return 60 / this.style.bpm / 4;
  }

  pan(position: number, time: number): void {
    this.melodyPan.pan.setTargetAtTime(position, time, 0.08);
  }

  play(event: NoteEvent, time: number, brightness: number): void {
    const instrument = this.sound.instruments[event.part];
    if (!instrument) return;
    const output = this.buses[BUS_OF[event.part]];
    const voice = {
      context: this.context, output, time, duration: event.steps * this.stepSeconds,
      velocity: event.velocity, brightness, frequency: 0,
    };
    if (event.notes.length === 0) instrument(voice);
    event.notes.forEach((note) => instrument({ ...voice, frequency: play.noteToFrequency(note) }));
    if (event.part === "kick" && this.sound.pump) {
      const { gain } = this.buses.pad;
      const level = this.sound.mix.pad.gain;
      gain.setTargetAtTime(level * (1 - this.sound.pump * event.velocity), time, 0.01);
      gain.setTargetAtTime(level, time + 0.07, 0.09);
    }
  }

  fadeOut(time: number, seconds: number): void {
    this.output.gain.setTargetAtTime(0, time, seconds / 4);
  }

  disconnect(): void {
    this.output.disconnect();
  }
}

const BACKGROUND_SECONDS = 8;   // how long the accompaniment lingers after the finger lifts
const FADE_SECONDS = 2.5;

/** Turns a stream of readings into sound. Works on a live or an offline audio context. */
export class Conductor {
  private readonly master: GainNode;
  private rack: Rack;
  private reading: Reading | null = null;
  private tier = 0;
  private step = 0;
  private lastMelodyStep = -99;
  private lastNote = 0;

  constructor(private readonly context: BaseAudioContext, private styleId: StyleId) {
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.2;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.ratio.value = 20;
    limiter.knee.value = 0;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    this.master = context.createGain();
    this.master.connect(compressor).connect(limiter).connect(context.destination);
    this.rack = new Rack(context, styleId, this.master);
  }

  get stepSeconds(): number {
    return this.rack.stepSeconds;
  }

  setReading(reading: Reading | null): void {
    this.reading = reading;
  }

  /** Begin a fresh phrase, with new effects so nothing old rings on. */
  restart(styleId: StyleId = this.styleId, fade = 0.4): void {
    const old = this.rack;
    old.fadeOut(this.context.currentTime, fade);
    setTimeout(() => old.disconnect(), fade * 1000 + 500);
    this.styleId = styleId;
    this.rack = new Rack(this.context, styleId, this.master);
    this.step = 0;
    this.tier = 0;
    this.lastMelodyStep = -99;
  }

  fadeOut(seconds = FADE_SECONDS): void {
    this.rack.fadeOut(this.context.currentTime, seconds);
  }

  /** Answer a touch at once instead of waiting for the beat. */
  respond(time: number): void {
    if (!this.reading || this.reading.level === null) return;
    this.rack.pan(this.reading.pan, time);
    this.sing(time, 2, 0.8);
    this.lastMelodyStep = this.step;
  }

  playStep(time: number): void {
    const { reading, rack, step } = this;
    if (reading) {
      this.tier = activityTier(reading.detail, step === 0 ? undefined : this.tier);
      rack.pan(reading.pan, time);
    }
    const brightness = reading?.level ?? 0.35;
    const events = planStep(rack.style, step, reading, this.tier);
    const justAnswered = step - this.lastMelodyStep < 2;
    for (const event of events) {
      if (event.part === "melody") {
        if (justAnswered) continue;
        this.lastMelodyStep = step;
        this.lastNote = event.notes[0];
      }
      rack.play(event, time, brightness);
    }
    // Follow the finger between melody notes when the value has moved to a new pitch.
    if (reading && reading.level !== null && step % 2 === 0 && step - this.lastMelodyStep >= 2) {
      const note = melodyNote(rack.style, chordIndexAt(rack.style, step), reading.level);
      if (Math.abs(note - this.lastNote) >= 3) {
        this.sing(time, 2, 0.7);
        this.lastMelodyStep = step;
      }
    }
    this.step += 1;
  }

  private sing(time: number, steps: number, velocity: number): void {
    const level = this.reading?.level ?? 0;
    this.lastNote = melodyNote(this.rack.style, chordIndexAt(this.rack.style, this.step), level);
    this.rack.play({ part: "melody", notes: [this.lastNote], steps, velocity }, time, level);
  }
}

const LOOKAHEAD_SECONDS = 0.08;
const TICK_MS = 20;

/** Live playback: owns the audio context and the clock. */
export class Player {
  private context?: AudioContext;
  private conductor?: Conductor;
  private timer?: ReturnType<typeof setInterval>;
  private nextStepAt = 0;
  private releasedAt = 0;
  private touching = false;
  private enabled = true;

  constructor(private styleId: StyleId) {}

  /** Null when the finger is off the map. */
  setReading(reading: Reading | null): void {
    if (!this.enabled) return;
    if (!reading) {
      if (!this.touching) return;
      this.touching = false;
      this.releasedAt = this.context?.currentTime ?? 0;
      this.conductor?.setReading(null);
      return;
    }
    const context = this.start();
    const conductor = this.conductor!;
    const isNewTouch = !this.touching;
    this.touching = true;
    conductor.setReading(reading);
    if (this.timer === undefined) {
      conductor.restart(this.styleId);
      this.nextStepAt = context.currentTime + 0.02;
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.tick();
    } else if (isNewTouch) {
      conductor.respond(context.currentTime + 0.005);
    }
  }

  setStyle(styleId: StyleId): void {
    this.styleId = styleId;
    if (this.timer === undefined) return;
    this.conductor!.restart(styleId);
    this.nextStepAt = this.context!.currentTime + 0.05;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop(0.3);
  }

  private start(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: "interactive" });
      this.conductor = new Conductor(this.context, this.styleId);
    }
    if (this.context.state === "suspended") void this.context.resume();
    return this.context;
  }

  private stop(fade?: number): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.touching = false;
    this.conductor?.setReading(null);
    this.conductor?.fadeOut(fade);
  }

  private tick(): void {
    const { context, conductor } = this;
    if (!context || !conductor) return;
    if (!this.touching && context.currentTime - this.releasedAt > BACKGROUND_SECONDS) {
      this.stop();
      return;
    }
    // After the computer sleeps or the tab stalls, continue from now instead of catching up.
    if (this.nextStepAt < context.currentTime - 0.25) this.nextStepAt = context.currentTime + 0.02;
    while (this.nextStepAt < context.currentTime + LOOKAHEAD_SECONDS) {
      conductor.playStep(Math.max(this.nextStepAt, context.currentTime));
      this.nextStepAt += conductor.stepSeconds;
    }
  }
}

/** Render a fixed reading to a buffer. Used to check levels and balance without speakers. */
export async function renderOffline(styleId: StyleId, reading: Reading, bars: number, sampleRate = 44100): Promise<AudioBuffer> {
  const stepSeconds = 60 / STYLES[styleId].bpm / 4;
  const steps = bars * STEPS_PER_BAR;
  const context = new OfflineAudioContext(2, Math.ceil((steps * stepSeconds + 1) * sampleRate), sampleRate);
  const conductor = new Conductor(context, styleId);
  conductor.setReading(reading);
  for (let step = 0; step < steps; step += 1) conductor.playStep(0.02 + step * stepSeconds);
  return context.startRendering();
}
