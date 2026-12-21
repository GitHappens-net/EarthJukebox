import Compare from "../components/Compare";
import Controls from "../components/Controls";
import MapView from "../components/MapView";
import Readout from "../components/Readout";
import Sidebar from "../components/Sidebar";
import type { Jukebox } from "../useJukebox";

export default function ExplorePage({ jukebox }: { jukebox: Jukebox }) {
  const { catalog, map, error, loadCatalog, showLayer, showPicture, openPicture } = jukebox;
  if (!catalog || !map) {
    return (
      <div className="panel flex min-h-72 flex-col items-center justify-center gap-3 text-center" role="status">
        <p className="text-xl font-semibold">{error ?? "Getting data from NASA…"}</p>
        {error ? (
          <button className="button-primary" type="button" onClick={() => (catalog ? showLayer(catalog.layers[0].id) : loadCatalog())}>
            Try again
          </button>
        ) : <p>The first start downloads the maps and takes a little longer.</p>}
      </div>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <section className="min-w-0" aria-label="Map">
        <MapView jukebox={jukebox} />
        <Controls jukebox={jukebox} />
        {error && <p className="mt-3 rounded-lg bg-[#fff8dc] px-3 py-2 font-semibold text-[#8c2f14]" role="alert">{error}</p>}
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <Readout jukebox={jukebox} />
          <Compare jukebox={jukebox} />
        </div>
        <article className="panel mt-4">
          <p className="eyebrow">About this {map.kind === "data" ? "data" : "picture"}</p>
          <h2 className="heading text-2xl">{map.info.title}</h2>
          <p className="mt-2 max-w-[75ch] leading-relaxed">{map.info.summary}</p>
          {map.kind === "data" && <p className="mt-2 text-sm">Source: {map.info.source}, from NASA GIBS.</p>}
        </article>
      </section>
      <Sidebar catalog={catalog} selectedId={map.info.id} showLayer={showLayer} showPicture={showPicture} openPicture={openPicture} />
    </div>
  );
}
