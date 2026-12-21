import { ExternalLink } from "lucide-react";

const team = ["Savvas Tzanetis", "Vasilis Zoidis", "Lydia Strantzia", "Giorgos Sivridis"];

export default function AboutPage() {
  return (
    <div className="panel mx-auto max-w-4xl !p-8">
      <h2 className="heading text-4xl">Listen to the planet</h2>
      <p className="mt-4 max-w-[70ch] text-lg leading-relaxed">
        TerraGroove turns NASA Earth data into music you can explore by touch. The melody follows the
        value at the place under your finger, and a 3D-printed map lets you feel where that place is.
      </p>
      <p className="mt-3 max-w-[70ch] leading-relaxed">
        The maps come from NASA's Global Imagery Browse Services. The app reads each colour back into the value it
        stands for, using the scales NASA publishes. Place names come from Natural Earth.
      </p>
      <div className="mt-8 grid gap-6 border-t border-black/15 pt-6 sm:grid-cols-2">
        <section>
          <h3 className="heading text-2xl">Team GitHappens</h3>
          <ul className="mt-2 space-y-1">{team.map((member) => <li key={member}>{member}</li>)}</ul>
        </section>
        <section>
          <h3 className="heading text-2xl">NASA Space Apps Challenge</h3>
          <p className="mt-2">Built for the Earth Information Jukebox challenge.</p>
          <a className="button-primary mt-3" href="https://github.com/GitHappens-net/EarthJukebox" target="_blank" rel="noreferrer">
            View the project <ExternalLink size={15} aria-hidden="true" />
          </a>
        </section>
      </div>
    </div>
  );
}
