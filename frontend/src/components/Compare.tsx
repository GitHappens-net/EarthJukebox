import { MapPin, Play } from "lucide-react";
import { compareSpots, formatMonth, type Spot } from "../earthMap";
import type { Jukebox } from "../useJukebox";

function Row({ label, spot, playing, empty }: { label: string; spot?: Spot; playing: boolean; empty: string }) {
  return (
    <li className={`compare-row ${playing ? "compare-playing" : ""}`}>
      <strong className="compare-label">{label}</strong>
      {spot ? (
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{spot.place}</span>
          <span className="block truncate text-xs">{spot.month ? `${spot.mapTitle}, ${formatMonth(spot.month)}` : spot.mapTitle}</span>
        </span>
      ) : <span className="flex-1 text-sm">{empty}</span>}
      {spot && <span className="shrink-0 font-semibold tabular-nums">{spot.valueText}</span>}
    </li>
  );
}

export default function Compare({ jukebox }: { jukebox: Jukebox }) {
  const { map, spot, marked, playing, muted, markSpot, playCompare } = jukebox;
  return (
    <article className="panel">
      <p className="eyebrow">Compare</p>
      <h2 className="heading text-2xl">Two places or two dates</h2>
      <ul className="mt-3 space-y-2">
        <Row label="A" spot={marked} playing={playing === "A"} empty="Touch a place, then mark it as A." />
        <Row label="B" spot={marked ? spot : undefined} playing={playing === "B"} empty="Then touch another place or change the month." />
      </ul>
      {marked && spot && (
        <p className="mt-3 text-sm font-semibold" role="status">
          {compareSpots(marked, spot, map?.kind === "data" ? map.info : undefined)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="button-secondary" type="button" onClick={markSpot} disabled={!spot} title="Mark this place as A (A)">
          <MapPin size={16} aria-hidden="true" /> {marked ? "Move A here" : "Mark as A"}
        </button>
        <button className="button-primary" type="button" onClick={playCompare} disabled={!marked || !spot || muted} title="Play A, then B (C)">
          <Play size={16} aria-hidden="true" /> Play A, then B
        </button>
      </div>
    </article>
  );
}
