import { CircleHelp, Compass, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { describeSpot } from "./earthMap";
import AboutPage from "./pages/AboutPage";
import ExplorePage from "./pages/ExplorePage";
import InstructionsPage from "./pages/InstructionsPage";
import { speak } from "./speech";
import { useJukebox } from "./useJukebox";

const PAGES = [
  ["explore", "Explore", Compass],
  ["about", "About", Info],
  ["instructions", "Instructions", CircleHelp],
] as const;

type Page = (typeof PAGES)[number][0];

export default function App() {
  const jukebox = useJukebox();
  const [page, setPage] = useState<Page>("explore");
  const { catalog, map, spot, showLayer, stepMonth, toggleMute, markSpot, playCompare } = jukebox;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.closest("select, input[type=text]")) return;
      const onControl = target.closest("button, a, summary, input") !== null;
      const layers = catalog?.layers ?? [];
      const current = layers.findIndex((layer) => layer.id === map?.info.id);

      const actions: Record<string, () => void> = {
        "?": () => setPage("instructions"),
        Escape: () => setPage("explore"),
        m: toggleMute,
        a: markSpot,
        c: playCompare,
        s: () => { if (spot) speak(describeSpot(spot)); },
        "[": () => stepMonth(-1),
        "]": () => stepMonth(1),
      };
      // Keep Space and the arrows for whatever control has the focus.
      if (!onControl) {
        actions[" "] = toggleMute;
        if (layers.length) {
          actions.ArrowDown = () => showLayer(layers[(current + 1) % layers.length].id);
          actions.ArrowUp = () => showLayer(layers[(Math.max(current, 0) + layers.length - 1) % layers.length].id);
        }
      }
      layers.forEach((layer, index) => {
        actions[String(index + 1)] = () => { setPage("explore"); showLayer(layer.id); };
      });

      const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [catalog, map, markSpot, playCompare, showLayer, spot, stepMonth, toggleMute]);

  return (
    <div className="min-h-screen">
      <header className="bg-[#15370D]">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <h1>
            <button className="font-display text-3xl text-white" type="button" onClick={() => setPage("explore")}>TERRA GROOVE</button>
          </h1>
          <nav className="flex gap-1 rounded-full bg-black/10 p-1 text-sm text-white" aria-label="Pages">
            {PAGES.map(([id, label, Icon]) => (
              <button
                className={`rounded-full px-3 py-1.5 font-bold transition-colors sm:px-4 ${page === id ? "bg-[#E5CD82] text-[#15370D]" : "hover:bg-white/10"}`}
                key={id}
                type="button"
                onClick={() => setPage(id)}
                aria-current={page === id ? "page" : undefined}
              >
                <Icon className="mr-1.5 mb-[2px] inline-block align-text-bottom" size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-5 sm:px-6">
        {page === "explore" && <ExplorePage jukebox={jukebox} />}
        {page === "about" && <AboutPage />}
        {page === "instructions" && <InstructionsPage />}
      </main>
    </div>
  );
}
