# Formica

You are one ant. Find the food, then carry it home to the mound, through ten miniature worlds that were never built for something your size.

**[Play it in your browser](https://jthompson05.github.io/formica/)** (about 20 MB to load, nothing to install)

[![The main menu: a red ant on a sunlit garden path](docs/cover.jpg)](https://jthompson05.github.io/formica/)

To play without a connection, download the [one-file version](https://jthompson05.github.io/formica/formica-offline.zip), unzip it and open `formica.html`.

## The game

![Ten seconds of play: hopping across a puddle, bouncing on mushrooms, riding a leaf and dodging the last boss](docs/play.webp)

Each world starts with the ant looking for food and ends at the mound. In between are raindrops heavier than you are, dung balls, antlions, a kitchen counter, a workshop full of moving steel and a campfire at night. The last five worlds each end in a fight with a giant insect.

| | |
| --- | --- |
| ![A garden path with the ant carrying a bun crumb](docs/garden.webp) | ![The book used to choose a world](docs/worlds.webp) |
| Morning Garden, the first world | Choosing a world |
| ![A giant spider in a purple, web-covered hollow](docs/matriarch.webp) | ![A river bank covered in autumn leaves](docs/autumn.webp) |
| The Matriarch, first of the five bosses | Autumn Rapids |
| ![A glowing scorpion on cracked, burning ground](docs/pyraxis.webp) | ![A drop of honeydew on a leaf with a beetle beside it](docs/honeydew.webp) |
| Pyraxis, the last boss | Honeydew and the beetle guarding it |

## Controls

| Key | Action |
| --- | --- |
| W A S D | Walk |
| Mouse | Look around |
| Space | Jump (hold to jump higher) |
| Shift | Run (running jumps go further) |
| F or click | Spray acid to stun bugs |
| R | Back to the last flag, if you get lost |
| Esc | Pause |

Gamepads work too. On a phone or tablet, your left thumb walks, your right thumb looks around, and there are buttons for jump, acid and pause. Push into bark, roots and rough rock faces to climb them.

The map in the corner shows the way: water is blue, drops are hatched, the dotted trail is still ahead of you and the gold line is where you have been.

## Shields

- You have three shields for a whole level. Every hit breaks one. So does every fall, which also puts you back at the last dew flag.
- Dew flags save your place but don't mend shields.
- Once a level, after a shield has broken, a drop of honeydew appears somewhere at random. It mends one shield, and a bug guards it. The map shows where it is.
- When the last shield breaks you restart the level. A page tells you what broke each one and how to get past it.

## Bosses

Worlds 6 to 10 end in a boss fight. Every attack is drawn on the ground before it lands. Each boss has one big attack that leaves it stunned if you dodge it: jump on the glowing spot while it's down. You get two extra shields for the fight, and a drop of honeydew at each new phase.

## The worlds

| | World | Boss |
| --- | --- | --- |
| 1 | Morning Garden | |
| 2 | Mushroom Hollow | |
| 3 | Rainfall | |
| 4 | Picnic Panic | |
| 5 | Antlion Desert | |
| 6 | The Weaver | The Matriarch |
| 7 | Kitchen Inferno | Blatta the Unkillable |
| 8 | The Workshop | Ironclad |
| 9 | Autumn Rapids | The Reaper |
| 10 | Ember Night | Pyraxis |

Finishing a world opens the next. Progress is saved in your browser. Add `?all` to the end of the address to open all of them.

## If it runs slowly

The game picks a quality level for your graphics card and lowers it by itself if it can't keep up. You can also choose one under Settings, and switch on the frame rate counter there. 
It needs a browser with WebGL 2. It was tested on Windows in Microsoft Edge, in Firefox, and in WebKit, the engine Safari uses. Safari itself needs version 16.4 or newer. The touch controls were tested with simulated phones and tablets, not on real ones.

## Changing the game

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run build
```

That writes `index.html`, the whole game in one file. Open it by double-clicking. `npm run dev` writes `dev.html` instead, which is easier to debug.

| Folder | What's in it |
| --- | --- |
| `src/levels/` | The ten worlds, one file each |
| `src/world/` | Obstacles, bosses, the honeydew, physics |
| `src/game/`, `src/actors/` | The ant, the camera, the insects |
| `src/gfx/` | The renderer: lighting, shadows, reflections, blur |
| `src/index.template.html`, `src/ui/` | The screens and the map |
| `assets/` | Textures, models and music, already packed for the game |
| `tools/` | The build script, and the scripts that made the assets |

## How updates reach the site

Every push to `main` runs [a workflow](.github/workflows/site.yml) that builds the game and puts it on GitHub Pages, which takes a minute or two. Players get the new version when they reload the page.

## Credits

Music by Scott Buckley, released under CC-BY 4.0. www.scottbuckley.com.au

Textures and models come from Poly Haven and ambientCG (CC0). It is built with [three.js](https://threejs.org). The full list, with every track, is in [CREDITS.md](CREDITS.md).
