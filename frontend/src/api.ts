export type LayerInfo = {
  id: string;
  title: string;
  summary: string;
  source: string;
  unit: string;
  decimals: number;
  low: number;
  high: number;
  curve: "linear" | "sqrt";
  words: string[];
  /** Newest month, or null when it could not be downloaded yet. */
  month: string | null;
  thumbnail: string;
};

export type PictureInfo = {
  id: string;
  title: string;
  summary: string;
  meanings: Record<string, string>;
};

export type Projection = { centerX: number; scaleX: number; centerLon: number; centerY: number; scaleY: number };

export type Catalog = {
  layers: LayerInfo[];
  pictures: PictureInfo[];
  places: { names: string[]; cells: string; borders: string };
  projection: Projection;
};

type MapFile = {
  id: string;
  image: string;
  width: number;
  height: number;
  /** Base64 bytes, one per cell: index into `values` and `levels`, 0 where there is no data. */
  cells: string;
  detail: string;
  values: number[];
  levels: number[];
};
export type DataFile = MapFile & { kind: "data"; month: string; bounds: number[]; scale: string[] };
export type PictureFile = MapFile & { kind: "picture"; title?: string; colors: string; colorNames: string[] };

type Failure = { error: string };

type JukeboxApi = {
  get_catalog: () => Promise<Catalog>;
  get_months: (layerId: string) => Promise<string[] | Failure>;
  load_layer: (layerId: string, month: string | null) => Promise<DataFile | Failure>;
  load_picture: (id: string) => Promise<PictureFile | Failure>;
  open_picture: () => Promise<PictureFile | Failure | null>;
};

declare global {
  interface Window {
    pywebview?: { api: JukeboxApi };
  }
}

/** Resolves once the Python side is reachable. */
export const backend: Promise<JukeboxApi> = new Promise((resolve) => {
  const check = () => {
    const api = window.pywebview?.api;
    if (api && typeof api.get_catalog === "function") resolve(api);
  };
  check();
  window.addEventListener("pywebviewready", check);
});

/** Turn the backend's {"error": ...} answers into exceptions. */
export async function ask<T>(call: (api: JukeboxApi) => Promise<T | Failure>): Promise<T> {
  const answer = await call(await backend);
  if (answer && typeof answer === "object" && "error" in answer) throw new Error(answer.error);
  return answer as T;
}
