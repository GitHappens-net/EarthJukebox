/**
 * What to play, separate from how it sounds.
 *
 * The data drives three things: the value sets the pitch of the melody, the local detail sets how
 * busy the arrangement is, and missing data silences the melody. Everything else is accompaniment.
 */

/** One reading of the map. `level` is the value on a 0..1 scale, or null where there is no data. */
export type Reading = { level: number | null; detail: number; pan: number };

export type StyleId = "electronic" | "ambient" | "orchestral";
export type Part = "pad" | "bass" | "melody" | "arp" | "kick" | "clap" | "hat" | "openHat" | "timpani";

export type NoteEvent = { part: Part; notes: number[]; steps: number; velocity: number };

type Chord = {
  bass: number;
  /** Sustained accompaniment, voiced close together so chords move smoothly. */
  pad: number[];
  /** Pitch classes the melody and arpeggio may use. */
  tones: number[];
};

/** [step in the bar, distance from the data note in chord tones, length in steps] */
type MelodyNote = [step: number, offset: number, steps: number];

export type Style = {
  id: StyleId;
  name: string;
  bpm: number;
  barsPerChord: number;
  melodyRange: [low: number, high: number];
  chords: Chord[];
  melody: [MelodyNote[], MelodyNote[], MelodyNote[], MelodyNote[]];
};

export const STEPS_PER_BAR = 16;

const chord = (bass: number, pad: number[], tones: number[]): Chord => ({ bass, pad, tones });

const C = 0, D = 2, Eb = 3, F = 5, G = 7, Ab = 8, Bb = 10, B = 11;

export const STYLES: Record<StyleId, Style> = {
  electronic: {
    id: "electronic",
    name: "Electronic",
    bpm: 98,
    barsPerChord: 1,
    melodyRange: [60, 86],
    chords: [
      chord(36, [55, 58, 60, 63], [C, Eb, G, Bb]),
      chord(41, [56, 60, 63, 65], [F, Ab, C, Eb]),
      chord(34, [53, 56, 58, 62], [Bb, D, F, Ab]),
      chord(39, [55, 58, 62, 67], [Eb, G, Bb, D]),
      chord(44, [56, 60, 63, 67], [Ab, C, Eb, G]),
      chord(41, [56, 60, 63, 67], [F, Ab, C, Eb]),
      chord(38, [53, 56, 60, 62], [D, F, Ab, C]),
      chord(43, [53, 55, 58, 62], [G, Bb, D, F]),
    ],
    melody: [
      [[0, 0, 6]],
      [[0, 0, 4], [6, 1, 2], [8, 0, 6]],
      [[0, 0, 3], [3, 1, 3], [6, 0, 2], [8, 0, 3], [11, -1, 3], [14, 1, 2]],
      [[0, 0, 2], [2, 1, 1], [3, 2, 1], [4, 0, 2], [6, 1, 2], [8, 0, 2], [10, 1, 1], [11, -1, 1], [12, 0, 2], [14, 2, 2]],
    ],
  },
  ambient: {
    id: "ambient",
    name: "Ambient",
    bpm: 60,
    barsPerChord: 2,
    melodyRange: [60, 86],
    chords: [
      chord(39, [58, 62, 65, 67], [Eb, G, Bb, D, F]),
      chord(36, [55, 58, 63, 67], [C, Eb, G, Bb]),
      chord(44, [55, 58, 60, 63], [Ab, C, Eb, Bb]),
      chord(34, [53, 58, 60, 65], [Bb, C, F]),
    ],
    melody: [
      [[0, 0, 12]],
      [[0, 0, 8], [10, 1, 6]],
      [[0, 0, 6], [6, 1, 4], [10, -1, 6]],
      [[0, 0, 4], [3, 2, 4], [6, 1, 4], [8, 0, 4], [11, 3, 4], [14, 1, 4]],
    ],
  },
  orchestral: {
    id: "orchestral",
    name: "Orchestral",
    bpm: 76,
    barsPerChord: 1,
    melodyRange: [60, 86],
    chords: [
      chord(36, [55, 60, 63], [C, Eb, G]),
      chord(44, [56, 60, 63], [Ab, C, Eb]),
      chord(39, [55, 58, 63], [Eb, G, Bb]),
      chord(34, [53, 58, 62], [Bb, D, F]),
      chord(41, [56, 60, 65], [F, Ab, C]),
      chord(36, [55, 60, 63], [C, Eb, G]),
      chord(38, [56, 60, 62], [D, F, Ab, C]),
      chord(43, [55, 59, 62], [G, B, D]),
    ],
    melody: [
      [[0, 0, 14]],
      [[0, 0, 8], [8, 1, 4], [12, 0, 4]],
      [[0, 0, 4], [4, 1, 4], [8, 0, 6], [14, -1, 2]],
      [[0, 0, 2], [2, 1, 2], [4, 2, 2], [6, 1, 2], [8, 0, 2], [10, -1, 2], [12, 0, 2], [14, 1, 2]],
    ],
  },
};

const TIER_EDGES = [0.2, 0.45, 0.75];
const TIER_MARGIN = 0.05;

export const TIER_NAMES = ["Calm", "Gentle", "Busy", "Very busy"] as const;

/** Activity 0..3 for a detail value. Passing the current tier avoids flicker at the edges. */
export function activityTier(detail: number, current?: number): number {
  const plain = TIER_EDGES.filter((edge) => detail >= edge).length;
  if (current === undefined || Math.abs(plain - current) !== 1) return plain;
  const edge = TIER_EDGES[Math.min(plain, current)];
  return Math.abs(detail - edge) < TIER_MARGIN ? current : plain;
}

/** Notes the melody can land on over a chord, leaving out those that grate against the pad. */
export function melodyLadder(style: Style, chordIndex: number): number[] {
  const { pad, tones } = style.chords[chordIndex];
  const [low, high] = style.melodyRange;
  const ladder: number[] = [];
  for (let note = low; note <= high; note += 1) {
    const clashes = pad.some((held) => (note - held + 120) % 12 === 1);
    if (tones.includes(note % 12) && !clashes) ladder.push(note);
  }
  return ladder;
}

/** The melody note for a value: always higher (or equal) for a higher value. */
export function melodyNote(style: Style, chordIndex: number, level: number, offset = 0): number {
  const [low, high] = style.melodyRange;
  const target = low + Math.min(1, Math.max(0, level)) * (high - low);
  const ladder = melodyLadder(style, chordIndex);
  let nearest = 0;
  ladder.forEach((note, index) => {
    if (Math.abs(note - target) < Math.abs(ladder[nearest] - target)) nearest = index;
  });
  return ladder[Math.min(ladder.length - 1, Math.max(0, nearest + offset))];
}

export const chordIndexAt = (style: Style, step: number): number =>
  Math.floor(step / (STEPS_PER_BAR * style.barsPerChord)) % style.chords.length;

/** Everything that starts on one sixteenth-note step. A null reading plays only the background. */
export function planStep(style: Style, step: number, reading: Reading | null, tier: number): NoteEvent[] {
  const events: NoteEvent[] = [];
  const add = (part: Part, notes: number[], steps: number, velocity: number) =>
    events.push({ part, notes, steps, velocity });

  const chordSteps = STEPS_PER_BAR * style.barsPerChord;
  const inBar = step % STEPS_PER_BAR;
  const inChord = step % chordSteps;
  const chordIndex = chordIndexAt(style, step);
  const { bass, pad, tones } = style.chords[chordIndex];
  const activity = reading && reading.level !== null ? tier : 0;

  if (inChord === 0) add("pad", pad, chordSteps, 0.7);

  if (style.id === "electronic" && activity >= 2) {
    if (inBar % 4 === 2) add("bass", [bass], 2, 0.8);
    if (activity === 3 && inBar % 8 === 7) add("bass", [bass + 12], 1, 0.55);
  } else if (style.id === "orchestral" && activity >= 2) {
    if (inBar % 4 === 0) add("bass", [bass], 3, inBar === 0 ? 0.8 : 0.6);
  } else if (inChord === 0) {
    add("bass", [bass], chordSteps - 1, 0.75);
  }

  if (!reading || reading.level === null) return events;

  for (const [at, offset, steps] of style.melody[tier]) {
    if (at !== inBar) continue;
    const length = Math.min(steps, chordSteps - inChord);
    add("melody", [melodyNote(style, chordIndex, reading.level, offset)], length, at % 4 === 0 ? 0.9 : 0.7);
  }

  const arpEvery = style.id === "ambient" ? (tier === 3 ? 4 : 0) : [0, 4, 2, 1][tier];
  const arpOffset = style.id === "ambient" ? 2 : 0;
  if (arpEvery && inBar % arpEvery === arpOffset % arpEvery) {
    const low = style.id === "orchestral" ? 48 : 67;
    const rungs = Array.from({ length: 19 }, (_, index) => low + index)
      .filter((note) => tones.includes(note % 12) && !pad.some((held) => (note - held + 120) % 12 === 1));
    const position = inBar / arpEvery | 0;
    const updown = position % (2 * rungs.length - 2);
    const rung = updown < rungs.length ? updown : 2 * rungs.length - 2 - updown;
    add("arp", [rungs[rung]], arpEvery, inBar % 4 === 0 ? 0.55 : 0.4);
  }

  if (style.id === "electronic" && tier >= 1) {
    if (tier === 1 ? inBar % 8 === 0 : inBar % 4 === 0) add("kick", [], 1, tier === 1 ? 0.6 : 0.9);
    if (tier >= 2 && inBar % 8 === 4) add("clap", [], 1, 0.6);
    if (tier === 3 && inBar === 14) add("openHat", [], 1, 0.45);
    else if (inBar % 4 === 2) add("hat", [], 1, 0.5);
    else if (tier === 3 && inBar % 2 === 1) add("hat", [], 1, 0.22);
  }
  if (style.id === "orchestral" && tier === 3 && (inBar === 0 || inBar === 10)) {
    add("timpani", [bass], 4, inBar === 0 ? 0.8 : 0.5);
  }
  return events;
}
