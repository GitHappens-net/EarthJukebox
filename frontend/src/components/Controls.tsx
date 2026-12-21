import { ChevronLeft, ChevronRight } from "lucide-react";
import { STYLES } from "../audio/music";
import { formatMonth } from "../earthMap";
import type { Jukebox } from "../useJukebox";

function MonthPicker({ jukebox }: { jukebox: Jukebox }) {
  const { map, months, loading, stepMonth, showLayer } = jukebox;
  if (map?.kind !== "data") return <p className="text-sm">Picture: sound follows brightness, not measured data.</p>;

  const position = months.indexOf(map.month);
  const listed = position < 0 ? [map.month] : months;
  const years = [...new Set(listed.map((month) => month.slice(0, 4)))].reverse();
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Month">
      <button className="round-button" type="button" onClick={() => stepMonth(-1)} disabled={position === 0 || months.length === 0} aria-label="Previous month" title="Previous month ([)">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <select
        className="picker"
        aria-label="Month"
        value={map.month}
        onChange={(event) => showLayer(map.info.id, event.target.value)}
      >
        {years.map((year) => (
          <optgroup key={year} label={year}>
            {listed.filter((month) => month.startsWith(year)).map((month) => (
              <option key={month} value={month}>{formatMonth(month)}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <button className="round-button" type="button" onClick={() => stepMonth(1)} disabled={position === months.length - 1 || months.length === 0} aria-label="Next month" title="Next month (])">
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      <span className="ml-2 text-sm" role="status">{loading && `Loading ${loading}…`}</span>
    </div>
  );
}

export default function Controls({ jukebox }: { jukebox: Jukebox }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <MonthPicker jukebox={jukebox} />
      <fieldset className="segments">
        <legend className="sr-only">Music style</legend>
        {Object.values(STYLES).map((style) => (
          <label key={style.id}>
            <input
              className="sr-only"
              type="radio"
              name="style"
              checked={jukebox.styleId === style.id}
              onChange={() => jukebox.chooseStyle(style.id)}
            />
            <span>{style.name}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
