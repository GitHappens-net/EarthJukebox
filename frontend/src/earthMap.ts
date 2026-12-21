import type { Reading } from "./audio/music";
import type { Catalog, DataFile, LayerInfo, PictureFile, PictureInfo, Projection } from "./api";

type Grid = { image: string; width: number; height: number; cells: Uint8Array; detail: Uint8Array; values: number[]; levels: number[] };

export type DataMap = Grid & { kind: "data"; info: LayerInfo; month: string; bounds: number[]; scale: string[] };
export type PictureMap = Grid & { kind: "picture"; info: PictureInfo; colors: Uint8Array; colorNames: string[] };
export type EarthMap = DataMap | PictureMap;

export type Places = { names: string[]; cells: Uint16Array };

/** Everything known about one touched point. */
export type Spot = {
  x: number;
  y: number;
  /** Which layer or picture it was read from, to know whether two spots can be compared. */
  mapId: string;
  mapTitle: string;
  month?: string;
  place: string;
  coordinates?: string;
  value: number | null;
  valueText: string;
  word: string;
  reading: Reading;
};

const bytes = (text: string): Uint8Array => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

const decodeGrid = (file: DataFile | PictureFile): Grid => ({
  image: file.image, width: file.width, height: file.height,
  cells: bytes(file.cells), detail: bytes(file.detail), values: file.values, levels: file.levels,
});

export const decodePlaces = (places: Catalog["places"]): Places =>
  ({ names: places.names, cells: new Uint16Array(bytes(places.cells).buffer) });

export const decodeData = (file: DataFile, info: LayerInfo): DataMap =>
  ({ ...decodeGrid(file), kind: "data", info, month: file.month, bounds: file.bounds, scale: file.scale });

export const decodePicture = (file: PictureFile, info?: PictureInfo): PictureMap => ({
  ...decodeGrid(file),
  kind: "picture",
  info: info ?? {
    id: file.id, title: file.title ?? "Your picture", meanings: {},
    summary: "Your own picture. Brighter areas play higher notes, and areas with more texture sound busier.",
  },
  colors: bytes(file.colors),
  colorNames: file.colorNames,
});

export function formatMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString("en", { month: "long", year: "numeric" });
}

export function toLonLat({ centerX, scaleX, centerLon, centerY, scaleY }: Projection, x: number, y: number): [lon: number, lat: number] {
  const degrees = 180 / Math.PI;
  const lon = ((x - centerX) / scaleX) * degrees + centerLon;
  return [((((lon + 180) % 360) + 360) % 360) - 180, 2 * Math.atan((centerY - y) / scaleY) * degrees];
}

const formatCoordinates = ([lon, lat]: [number, number]): string =>
  `${Math.abs(lat).toFixed(0)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(0)}° ${lon < 0 ? "W" : "E"}`;

export const formatValue = (value: number, { decimals, unit }: Pick<LayerInfo, "decimals" | "unit">): string => {
  const number = value.toFixed(decimals).replace(/^-(0(\.0*)?)$/, "$1").replace("-", "−");
  return unit === "NDVI" ? number : unit.startsWith("%") ? `${number}${unit}` : `${number} ${unit}`;
};

const REACH = 2;    // cells averaged in each direction

/** Read the map at a position given as fractions of its width and height. */
export function readSpot(map: EarthMap, x: number, y: number, places: Places, projection: Projection): Spot {
  const column = Math.min(map.width - 1, Math.max(0, Math.floor(x * map.width)));
  const row = Math.min(map.height - 1, Math.max(0, Math.floor(y * map.height)));
  const center = row * map.width + column;

  let count = 0, total = 0, value = 0, level = 0;
  for (let r = Math.max(0, row - REACH); r <= Math.min(map.height - 1, row + REACH); r += 1) {
    for (let c = Math.max(0, column - REACH); c <= Math.min(map.width - 1, column + REACH); c += 1) {
      const cell = map.cells[r * map.width + c];
      total += 1;
      if (!cell) continue;
      count += 1;
      value += map.values[cell];
      level += map.levels[cell];
    }
  }
  const known = count > total / 3;
  value /= count || 1;
  level /= count || 1;

  const reading: Reading = { level: known ? level : null, detail: map.detail[center] / 255, pan: (x - 0.5) * 1.2 };
  const base = { x, y, mapId: map.info.id, mapTitle: map.info.title, value: known ? value : null, reading };

  if (map.kind === "picture") {
    const color = map.colorNames[map.colors[center]];
    return { ...base, place: color, valueText: `${Math.round(value)}% bright`, word: map.info.meanings[color] ?? "" };
  }
  const { info } = map;
  const bound = map.bounds[map.cells[center]];
  const prefix = bound > 0 ? "over " : bound < 0 && value > info.low ? "under " : "";
  return {
    ...base,
    month: map.month,
    place: places.names[places.cells[center]] || "Open sea",
    coordinates: formatCoordinates(toLonLat(projection, x, y)),
    valueText: known ? prefix + formatValue(value, info) : "No data here",
    word: known ? info.words[Math.min(info.words.length - 1, Math.floor(level * info.words.length))] : "",
  };
}

/** One sentence for screen readers and speech. */
export function describeSpot(spot: Spot): string {
  if (spot.value === null) return `${spot.place}. No ${spot.mapTitle.toLowerCase()} data here.`;
  const value = spot.valueText.replace("−", "minus ").replace("°C", "degrees").replace("µg/m³", "micrograms per cubic metre")
    .replace("mm/day", "millimetres a day").replace("ppb", "parts per billion").replace("ppm", "parts per million");
  return `${spot.place}. ${value}${spot.word ? `, ${spot.word}` : ""}.`;
}

/** How B differs from A, or why they cannot be compared. */
export function compareSpots(a: Spot, b: Spot, info?: LayerInfo): string {
  if (a.mapId !== b.mapId) return "These come from different maps, so only the sound can be compared.";
  if (a.value === null || b.value === null) return "One of these places has no data.";
  const difference = b.value - a.value;
  const size = Math.abs(difference);
  const text = info ? formatValue(size, info) : `${Math.round(size)}%`;
  if (Number.parseFloat(text) === 0) return "A and B are about the same.";
  return `B is ${text} ${info ? (difference > 0 ? "higher" : "lower") : difference > 0 ? "brighter" : "darker"} than A.`;
}
