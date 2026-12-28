# Cogni Kohi

_No coffee, no pondering._

My personal wiki for teaching myself school subjects and other things I am curious about.

**Live site: <https://morningkohi.github.io>**

This README explains how the website is built up.

## From a note to a web page

```mermaid
flowchart LR
  A["Obsidian<br/>(on my computer)"] -->|commit and push| C["GitHub<br/>branch v5"]
  B["Pages CMS<br/>(in the browser)"] -->|save| C
  C --> D["GitHub Actions<br/>builds with Quartz"]
  D --> E["GitHub Pages<br/>the live site"]
```

1. **Writing.** Pages are Markdown files in [`content/`](content). I open that folder as an Obsidian vault, or edit in the browser with [Pages CMS](https://pagescms.org), which is set up in [`.pages.yml`](.pages.yml). Images go in `content/attachments/`.
2. **Building.** Every push to `v5` starts [`deploy.yml`](.github/workflows/deploy.yml). It installs Node and the Quartz plugins, then runs `npx quartz build`, which turns the Markdown into static HTML, CSS and JavaScript.
3. **Publishing.** The result is deployed to GitHub Pages. There is no server or database behind it.

## What the pages can do

[Quartz 5](https://quartz.jzhao.xyz/) is the static site generator underneath. Through it the wiki has:

- wikilinks between pages (`[[Page title]]`), backlinks and a graph view
- search, a file explorer and a table of contents
- LaTeX equations, code highlighting, callouts and Mermaid diagrams
- Obsidian Canvas boards as zoomable pages
- a dark mode and a light mode

## Where things are

| Path | What it holds |
| --- | --- |
| `content/` | The wiki's pages and attachments |
| [`quartz.config.yaml`](quartz.config.yaml) | Site title, theme ([Things](https://github.com/saberzero1/quartz-themes), through Quartz Themes), fonts and plugins |
| [`quartz/styles/custom.scss`](quartz/styles/custom.scss) | The sky, mountains, title and everything else about the look |
| [`quartz/components/scripts/`](quartz/components/scripts) | The moving parts of the scenery |
| `quartz/` (the rest) | Quartz itself |
| [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | The build and publish steps |
| [`.pages.yml`](.pages.yml) | What Pages CMS can edit |

## The scenery

The background is the part added on top of Quartz. Dark mode is a night sky with turning, twinkling stars, shooting stars and a fighter jet (a Saab Gripen) that flies past now and then. Light mode is a sunrise with a moving sun, drifting clouds and a helicopter (an AW159 Wildcat). Both have mountains, a radio mast and a steampunk airship, and the title has a steaming pixel-art coffee cup.

It is drawn in layers, from back to front:

1. Sky, stars, sun, clouds and the airship
2. Mountains and the radio mast
3. Jet or helicopter
4. The page's text

| File | Draws |
| --- | --- |
| [`flyby.ts`](quartz/components/scripts/flyby.ts) | A small 3D renderer and flight planner, shared by the aircraft |
| [`jet.inline.ts`](quartz/components/scripts/jet.inline.ts) | The jet |
| [`heli.inline.ts`](quartz/components/scripts/heli.inline.ts) | The helicopter |
| [`airship.inline.ts`](quartz/components/scripts/airship.inline.ts) | The airship, which also fades when it passes behind text |
| [`sky.inline.ts`](quartz/components/scripts/sky.inline.ts) | The sun's path, the sky colour and the clouds |
| [`mast.inline.ts`](quartz/components/scripts/mast.inline.ts) | The radio mast |

The aircraft are low-poly models written as code and drawn on a 2D canvas, without a 3D library. For visitors who have asked their device for reduced motion, the scene holds still.

One file belonging to Quartz is changed: [`componentResources.ts`](quartz/plugins/emitters/componentResources.ts) adds these scripts to the site. Check it after updating Quartz.

## Running it locally

You need [Node.js](https://nodejs.org) 22.22 or newer.

```bash
npm ci
npx quartz plugin install
npx quartz build --serve
```

Then open <http://localhost:8080>.

## Credits

Built with [Quartz](https://github.com/jackyzha0/quartz) by jackyzha0 and contributors, under the [MIT License](LICENSE.txt).
