import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask, type Catalog } from "./api";
import { Player } from "./audio/engine";
import type { StyleId } from "./audio/music";
import { STYLES } from "./audio/music";
import {
  decodeData, decodePicture, decodePlaces, formatMonth, readSpot, type EarthMap, type Places, type Spot,
} from "./earthMap";

const STYLE_KEY = "terragroove-style";
const COMPARE_MS = 3400;

const message = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

function savedStyle(): StyleId {
  const saved = localStorage.getItem(STYLE_KEY);
  return saved && saved in STYLES ? (saved as StyleId) : "electronic";
}

/** All app state: the loaded map, the touched spot, the A mark and the music. */
export function useJukebox() {
  const [catalog, setCatalog] = useState<Catalog>();
  const [map, setMap] = useState<EarthMap>();
  const [months, setMonths] = useState<string[]>([]);
  const [loading, setLoading] = useState<string>();
  const [error, setError] = useState<string>();
  const [spot, setSpot] = useState<Spot>();
  const [touching, setTouching] = useState(false);
  const [marked, setMarked] = useState<Spot>();
  const [playing, setPlaying] = useState<"A" | "B">();
  const [styleId, setStyleId] = useState<StyleId>(savedStyle);
  const [muted, setMuted] = useState(false);

  const player = useRef<Player>(null);
  player.current ??= new Player(styleId);
  const request = useRef(0);
  const compareTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const places = useMemo<Places | undefined>(() => catalog && decodePlaces(catalog.places), [catalog]);

  /** Load a map; only the newest request may change the screen. */
  const show = useCallback(async (label: string, load: () => Promise<EarthMap | undefined>) => {
    const ticket = ++request.current;
    setLoading(label);
    setError(undefined);
    try {
      const next = await load();
      if (ticket === request.current && next) setMap(next);
    } catch (reason) {
      if (ticket === request.current) setError(message(reason));
    } finally {
      if (ticket === request.current) setLoading(undefined);
    }
  }, []);

  const showLayer = useCallback((id: string, month?: string) => {
    const info = catalog?.layers.find((layer) => layer.id === id);
    if (!info) return;
    void show(month ? formatMonth(month) : info.title, async () =>
      decodeData(await ask((api) => api.load_layer(id, month ?? info.month)), info));
  }, [catalog, show]);

  const showPicture = useCallback((id: string) => {
    const info = catalog?.pictures.find((picture) => picture.id === id);
    void show(info?.title ?? "picture", async () => decodePicture(await ask((api) => api.load_picture(id)), info));
  }, [catalog, show]);

  const openPicture = useCallback(() => {
    void show("your picture", async () => {
      const file = await ask((api) => api.open_picture());
      return file ? decodePicture(file) : undefined;
    });
  }, [show]);

  const loadCatalog = useCallback(() => {
    setError(undefined);
    ask((api) => api.get_catalog()).then(setCatalog, (reason) => setError(message(reason)));
  }, []);
  useEffect(loadCatalog, [loadCatalog]);

  useEffect(() => {
    if (catalog) showLayer((catalog.layers.find((layer) => layer.month) ?? catalog.layers[0]).id);
  }, [catalog, showLayer]);

  const layerId = map?.kind === "data" ? map.info.id : undefined;
  useEffect(() => {
    setMonths([]);
    if (!layerId) return;
    let current = true;
    ask((api) => api.get_months(layerId)).then((list) => current && setMonths(list), () => undefined);
    return () => { current = false; };
  }, [layerId]);

  const stopCompare = useCallback(() => {
    clearTimeout(compareTimer.current);
    setPlaying(undefined);
  }, []);

  const touch = useCallback((x: number, y: number) => {
    if (!map || !places || !catalog) return;
    stopCompare();
    const next = readSpot(map, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)), places, catalog.projection);
    setSpot(next);
    setTouching(true);
    player.current!.setReading(next.reading);
  }, [catalog, map, places, stopCompare]);

  const release = useCallback(() => {
    setTouching(false);
    player.current!.setReading(null);
  }, []);

  // A new map or month under a resting finger changes the reading.
  const latest = useRef({ spot, touching });
  latest.current = { spot, touching };
  useEffect(() => {
    const { spot: last, touching: held } = latest.current;
    if (!map || !places || !catalog || !last) return;
    if (map.kind === "picture" || last.month === undefined) {
      if (last.mapId !== map.info.id) {
        setSpot(undefined);
        release();
      }
      return;
    }
    const next = readSpot(map, last.x, last.y, places, catalog.projection);
    setSpot(next);
    if (held) player.current!.setReading(next.reading);
  }, [catalog, map, places, release]);

  const pendingMonth = useRef<string>(undefined);
  useEffect(() => { if (!loading) pendingMonth.current = undefined; }, [loading]);

  const stepMonth = useCallback((direction: number) => {
    if (map?.kind !== "data" || months.length === 0) return;
    // While a month is still loading, step on from the one that was asked for.
    const wanted = pendingMonth.current ?? map.month;
    const at = months.indexOf(wanted);
    const next = months[Math.min(months.length - 1, Math.max(0, (at < 0 ? months.length - 1 : at) + direction))];
    if (next === wanted) return;
    pendingMonth.current = next;
    showLayer(map.info.id, next);
  }, [map, months, showLayer]);

  const chooseStyle = useCallback((id: StyleId) => {
    setStyleId(id);
    localStorage.setItem(STYLE_KEY, id);
    player.current!.setStyle(id);
  }, []);

  const toggleMute = useCallback(() => setMuted((value) => !value), []);
  useEffect(() => player.current!.setEnabled(!muted), [muted]);

  const markSpot = useCallback(() => setMarked(latest.current.spot), []);

  const playCompare = useCallback(() => {
    const b = latest.current.spot;
    if (!marked || !b) return;
    clearTimeout(compareTimer.current);
    setTouching(false);
    setPlaying("A");
    player.current!.setReading(null);
    player.current!.setReading(marked.reading);
    compareTimer.current = setTimeout(() => {
      setPlaying("B");
      player.current!.setReading(null);
      player.current!.setReading(b.reading);
      compareTimer.current = setTimeout(() => {
        setPlaying(undefined);
        player.current!.setReading(null);
      }, COMPARE_MS);
    }, COMPARE_MS);
  }, [marked]);

  useEffect(() => {
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, [release]);

  return {
    catalog, map, months, loading, error, spot, touching, marked, playing, styleId, muted,
    loadCatalog, showLayer, showPicture, openPicture, stepMonth, touch, release, chooseStyle, toggleMute, markSpot, playCompare,
  };
}

export type Jukebox = ReturnType<typeof useJukebox>;
