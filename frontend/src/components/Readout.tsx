import { AudioLines } from "lucide-react";
import { useEffect, useState } from "react";
import { activityTier, TIER_NAMES } from "../audio/music";
import { describeSpot, formatMonth, formatValue, type DataMap, type PictureMap } from "../earthMap";
import { speak } from "../speech";
import type { Jukebox } from "../useJukebox";

function Scale({ map, jukebox }: { map: DataMap; jukebox: Jukebox }) {
  const { spot, marked } = jukebox;
  const { info } = map;
  const pointer = (level: number | null | undefined, label: string) =>
    level === null || level === undefined ? null : (
      <span className="scale-pointer" style={{ left: `${level * 100}%` }}>{label}</span>
    );
  const middle = info.curve === "sqrt" ? info.low + (info.high - info.low) / 4 : (info.low + info.high) / 2;
  return (
    <div className="mt-5" aria-hidden="true">
      <div className="scale" style={{ background: `linear-gradient(to right, ${map.scale.join(", ")})` }}>
        {marked?.mapId === info.id && pointer(marked.reading.level, "A")}
        {pointer(spot?.reading.level, "")}
      </div>
      <div className="mt-1 flex justify-between text-xs">
        <span>{formatValue(info.low, info)}</span>
        <span>{formatValue(middle, info)}</span>
        <span>{formatValue(info.high, info)}</span>
      </div>
    </div>
  );
}

const SWATCHES: Record<string, string> = {
  Black: "#1a1a1a", White: "#ffffff", Red: "#c62828", Orange: "#ef8a17", Yellow: "#f2d338",
  Green: "#3f9a45", Blue: "#3f78c0", Purple: "#9a68bd",
};

function Meanings({ map }: { map: PictureMap }) {
  const entries = Object.entries(map.info.meanings);
  if (entries.length === 0) return null;
  return (
    <ul className="mt-4 space-y-1.5 text-sm">
      {entries.map(([color, meaning]) => (
        <li className="flex gap-2" key={color}>
          <span className="mt-1 h-3 w-3 shrink-0 rounded-full ring-1 ring-black/25" style={{ background: SWATCHES[color] }} aria-hidden="true" />
          <span><strong>{color}:</strong> {meaning}</span>
        </li>
      ))}
    </ul>
  );
}

/** Announce the place once the finger has settled, not on every movement. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 700);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

export default function Readout({ jukebox }: { jukebox: Jukebox }) {
  const { map, spot, touching } = jukebox;
  const announcement = useSettled(spot ? describeSpot(spot) : "");
  if (!map) return null;

  return (
    <article className="panel">
      <p className="sr-only" aria-live="polite">{announcement}</p>
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{touching ? "You are hearing" : spot ? "Last touched" : "Getting started"}</p>
        {spot && (
          <button className="text-button" type="button" onClick={() => speak(describeSpot(spot))} title="Say it aloud (S)">
            <AudioLines size={16} aria-hidden="true" /> Say it
          </button>
        )}
      </div>
      {spot ? (
        <>
          <h2 className="heading text-2xl">{spot.place}</h2>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {spot.valueText}
            {spot.word && <span className="ml-2 text-base font-normal">{spot.word}</span>}
          </p>
          <p className="mt-1 text-sm">
            {[spot.coordinates, spot.month && formatMonth(spot.month)].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-1 text-sm">
            {spot.reading.level === null
              ? "Only the background plays where there is no data."
              : `Rhythm: ${TIER_NAMES[activityTier(spot.reading.detail)].toLowerCase()}, from how much the ${map.kind === "data" ? "value" : "picture"} changes around here.`}
          </p>
        </>
      ) : (
        <>
          <h2 className="heading text-2xl">Press and drag on the map</h2>
          <p className="mt-1">Higher notes mean higher values. A busier rhythm means the values change quickly around that place.</p>
        </>
      )}
      {map.kind === "data" ? <Scale map={map} jukebox={jukebox} /> : <Meanings map={map} />}
    </article>
  );
}
