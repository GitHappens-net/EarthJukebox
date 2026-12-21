# TerraGroove (Earth Jukebox)

Explore NASA Earth data by touch and hear it as music. Built by team GitHappens for the 2026 NASA Space Apps Challenge.

Move across a world map and the music follows the data under your finger. A 3D-printed map that matches the one on screen can sit on a laptop touchpad, so the app can be used without seeing the screen.

## What you hear

| In the data | In the music |
| :--- | :--- |
| Value at the point, such as °C or mm of rain | Pitch and brightness of the melody: higher value, higher note |
| How much the value changes nearby | Rhythm: from calm to very busy |
| West to east | Left to right in your headphones |
| No data | The melody stops and only the background plays |

There are three music styles: Electronic, Ambient and Orchestral. All sound is generated in the app, with no samples or outside services.

## Data

Eight monthly layers from [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api):

1. Air temperature (MERRA-2)
2. Sea surface temperature (GHRSST MUR)
3. Rain and snow (MERRA-2)
4. Fine dust, PM2.5 (MERRA-2)
5. Carbon monoxide (AIRS)
6. Carbon dioxide (AIRS, 2010 to 2017 only)
7. Vegetation (MODIS)
8. Soil moisture (SMAP)

GIBS serves maps as coloured images. The app uses NASA's published colour scales to turn each colour back into a value, so readings are as fine as the steps of that scale. Some layers use the first day of the month instead of a monthly average.

The app downloads what it needs by itself. When it starts, it gets the newest month of every layer from NASA, and other months when you open them. Everything is kept in `backend/earth_jukebox/data/`, so it is only downloaded once and works offline afterwards. You can delete that folder at any time; the app fills it again.

The first start needs an internet connection.

The **Pictures** section holds seven NASA visualisations and can open your own image. They are downloaded from this repository the first time you open them. Pictures have no measured values, so their sound follows brightness.

## Install

You need Python 3.10 or newer and Node.js 20, or 22 and newer. On Windows, in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install numpy opencv-python pywebview
npm --prefix frontend ci
npm --prefix frontend run build
```

On macOS and Linux, use `.venv/bin/python` instead of `.\.venv\Scripts\python`. To use a touchpad on Linux, also install `evdev`.

## Run

```powershell
.\.venv\Scripts\python backend\main.py
```

| Option | Meaning |
| :--- | :--- |
| `--input auto` | On Linux, the touchpad if one is found. Otherwise the mouse (default) |
| `--input touchpad` | Use the touchpad with the printed map. On Windows you need this option |
| `--input browser` | Mouse, touchscreen and keyboard only |
| `--device PATH` | Linux touchpad device, for example `/dev/input/event7` |
| `--dev` | Load the UI from the Vite dev server (`npm --prefix frontend run dev`) |

The printed map needs raw touch positions. This works with Windows precision touchpads, and on Linux through `evdev`, where your user must be in the `input` group. On macOS, use the mouse or keyboard.

## Keyboard

| Key | Action |
| :--- | :--- |
| `1` to `8` | Choose NASA data |
| `[` and `]` | Previous or next month |
| `S` | Say the place and value aloud |
| `A` | Mark this place as A |
| `C` | Play A, then B |
| `M` or `Space` | Sound on or off |
| Arrow keys | Move on the map when it is selected, otherwise change the data |
| `Shift` + arrows | Move in bigger steps |
| `?` / `Esc` | Instructions / back to the map |

## Project layout

```text
3D files/                 Printable tactile map
backend/main.py           Desktop window and the methods the UI calls
backend/earth_jukebox/
  layers.json             The NASA layers: units, ranges, descriptions
  nasa.py                 Gets NASA maps and turns colours into values
  storage.py              Downloads files and keeps local copies
  places.py               Country and ocean names, and borders
  projection.py           Map projection, fitted to the printed map
  pictures.py             Reads pictures by brightness and colour
  touchpad.py             Raw touch positions on Windows and Linux
  pictures.json           Titles and descriptions of the pictures
  data/                   Downloaded files, not in git
frontend/src/
  audio/music.ts          What is played: chords, melody, rhythm
  audio/instruments.ts    The synthesised instruments
  audio/engine.ts         Timing, mixing and effects
  earthMap.ts             Reads the map at a point and compares two points
  useJukebox.ts           App state
```

## Credits

Imagery and data: NASA Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System, and NASA visualisations. Borders and place names: [Natural Earth](https://www.naturalearthdata.com/), public domain.

## License

[MIT](LICENSE)
