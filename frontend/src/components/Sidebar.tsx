import { Database, FolderOpen } from "lucide-react";
import { memo } from "react";
import type { Catalog } from "../api";
import type { Jukebox } from "../useJukebox";

type Props = { catalog: Catalog; selectedId?: string } & Pick<Jukebox, "showLayer" | "showPicture" | "openPicture">;

function Sidebar({ catalog, selectedId, showLayer, showPicture, openPicture }: Props) {
  return (
    <aside className="panel flex min-w-0 flex-col !p-3" aria-label="Choose what to explore">
      <h2 className="heading flex items-center gap-2 px-1 pb-2 text-xl">
        <Database size={18} aria-hidden="true" /> NASA data
      </h2>
      <ul className="space-y-2">
        {catalog.layers.map((layer, index) => (
          <li key={layer.id}>
            <button
              className={`dataset-card ${layer.id === selectedId ? "dataset-card-selected" : ""}`}
              type="button"
              onClick={() => showLayer(layer.id)}
              aria-pressed={layer.id === selectedId}
              aria-keyshortcuts={String(index + 1)}
            >
              <img className="h-10 w-[72px] shrink-0 rounded-md bg-[#3b443a] object-cover" src={layer.thumbnail || undefined} alt="" />
              <span className="min-w-0">
                <strong className="block text-sm leading-tight">{layer.title}</strong>
                <span className="mt-0.5 block text-xs leading-tight">{layer.source.split(",")[0]}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <details className="mt-3 border-t border-black/15 pt-2" open={catalog.pictures.some((picture) => picture.id === selectedId) || undefined}>
        <summary className="cursor-pointer rounded px-1 py-1 font-semibold">Pictures</summary>
        <ul className="mt-1">
          {catalog.pictures.map((picture) => (
            <li key={picture.id}>
              <button
                className={`picture-link ${picture.id === selectedId ? "picture-link-selected" : ""}`}
                type="button"
                onClick={() => showPicture(picture.id)}
                aria-pressed={picture.id === selectedId}
              >
                {picture.title}
              </button>
            </li>
          ))}
        </ul>
        <button className="button-secondary mt-2" type="button" onClick={openPicture}>
          <FolderOpen size={16} aria-hidden="true" /> Open your own picture
        </button>
      </details>
    </aside>
  );
}

export default memo(Sidebar);
