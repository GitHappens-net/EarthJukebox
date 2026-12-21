const steps = [
  ["Choose data", "Pick a NASA layer on the right. Change the month under the map."],
  ["Press and drag", "Hold the mouse button and move across the map. With the 3D-printed map on a supported touchpad, just touch it."],
  ["Listen", "Higher notes mean higher values. A busier rhythm means values change quickly around that place. Left and right in your headphones follow west and east."],
  ["Compare", "Mark a place as A, touch another place or change the month, then play A and B one after the other."],
];

const shortcuts = [
  ["1 – 8", "Choose NASA data"],
  ["[  and  ]", "Previous or next month"],
  ["S", "Say the place and value aloud"],
  ["A", "Mark this place as A"],
  ["C", "Play A, then B"],
  ["M or Space", "Sound on or off"],
  ["Arrow keys", "Move on the map when it is selected (Tab), or change the data"],
  ["Shift + arrows", "Move in bigger steps"],
  ["Esc", "Back to the map"],
];

export default function InstructionsPage() {
  return (
    <div className="panel mx-auto max-w-4xl !p-8">
      <h2 className="heading text-4xl">How to explore</h2>
      <ol className="mt-6 grid gap-6 md:grid-cols-2">
        {steps.map(([title, text], index) => (
          <li key={title}>
            <h3 className="text-xl font-bold text-[#15370D]">{index + 1}. {title}</h3>
            <p className="mt-1 leading-relaxed">{text}</p>
          </li>
        ))}
      </ol>
      <h2 className="heading mt-8 border-t border-black/15 pt-6 text-2xl">Keyboard</h2>
      <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        {shortcuts.map(([key, action]) => (
          <div className="contents" key={key}>
            <dt><kbd className="rounded bg-[#FFF2B4] px-2 py-0.5 font-sans font-bold text-[#15370D]">{key}</kbd></dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
