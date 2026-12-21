import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Jukebox } from "../useJukebox";

const KEY_RELEASE_MS = 2500;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

const at = ({ x, y }: { x: number; y: number }): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%` });

export default function MapView({ jukebox }: { jukebox: Jukebox }) {
  const { catalog, map, spot, touching, marked, playing, muted, touch, release, toggleMute } = jukebox;
  const surface = useRef<HTMLDivElement>(null);
  const lastPadTouch = useRef(-Infinity);
  const keyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const onPad = (event: Event) => {
      const { x, y, touching: down } = (event as CustomEvent<{ x: number; y: number; touching: boolean }>).detail;
      lastPadTouch.current = performance.now();
      if (down) touch(x, y);
      else release();
    };
    window.addEventListener("pad-update", onPad);
    return () => window.removeEventListener("pad-update", onPad);
  }, [release, touch]);

  // Leaving the page must not leave the music hanging.
  useEffect(() => () => {
    clearTimeout(keyTimer.current);
    release();
  }, [release]);

  if (!map) return null;

  const touchAt = (event: PointerEvent) => {
    const box = surface.current!.getBoundingClientRect();
    touch((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const move = ARROWS[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const size = event.shiftKey ? 0.06 : 0.012;
    const from = spot ?? { x: 0.5, y: 0.5 };
    touch(from.x + move[0] * size, from.y + move[1] * size * (map.width / map.height));
    clearTimeout(keyTimer.current);
    keyTimer.current = setTimeout(release, KEY_RELEASE_MS);
  };

  return (
    <div className="map-frame" style={{ aspectRatio: `${map.width} / ${map.height}` }}>
      <div
        ref={surface}
        className={`map-surface ${touching ? "map-touching" : ""}`}
        role="application"
        tabIndex={0}
        aria-label={`Map of ${map.info.title.toLowerCase()}. Move with the arrow keys, hold Shift for bigger steps, press S to hear where you are.`}
        onPointerDown={(event) => {
          // A tap on the touchpad also arrives here as a click, at the wrong place.
          if (event.button !== 0 || performance.now() - lastPadTouch.current < 500) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          touchAt(event);
        }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) touchAt(event); }}
        onLostPointerCapture={release}
        onKeyDown={onKeyDown}
      >
        <img src={map.image} alt="" draggable={false} />
        {map.kind === "data" && catalog?.places.borders && <img className="map-borders" src={catalog.places.borders} alt="" draggable={false} />}
        {marked && marked.mapId === map.info.id && (
          <span className={`map-pin ${playing === "A" ? "map-pin-playing" : ""}`} style={at(marked)} aria-hidden="true">A</span>
        )}
        {spot && (
          <span
            className={`map-cursor ${touching || playing === "B" ? "map-cursor-active" : ""}`}
            style={at(spot)}
            aria-hidden="true"
          />
        )}
      </div>
      <button className="map-button" type="button" onClick={toggleMute} aria-pressed={muted} title={muted ? "Turn sound on (M)" : "Turn sound off (M)"}>
        {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
        <span className="sr-only">Mute</span>
      </button>
    </div>
  );
}
