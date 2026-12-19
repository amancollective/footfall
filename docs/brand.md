# Footfall brand

![Footfall brand board](brand-board.png)

**The idea:** Footprints on a page: each reader leaves a mark, and none of them can be followed home.

## Files

All in [`assets/brand`](../assets/brand).

| File | Use it for |
| --- | --- |
| `footfall-logo.svg` | The main logo on light backgrounds. |
| `footfall-logo-on-dark.svg` | The logo on dark backgrounds. |
| `footfall-logo-transparent.png` | The main logo where SVG isn't accepted. |
| `footfall-logo-on-bg.svg` / `.png` | The logo on its own background colour, for social posts and previews. |
| `footfall-wordmark.svg`, `footfall-wordmark-on-dark.svg` | The name alone, where the symbol already appears nearby. |
| `footfall-symbol.svg`, `footfall-symbol-on-dark.svg` | The symbol alone: avatars, favicons, small spaces. |
| `footfall-app-icon.svg`, `footfall-app-icon-1024.png` | App and home screen icons. |

## Colour

| Name | Hex | Use |
| --- | --- | --- |
| Paper | `#F5F5F2` | The main background. |
| Card | `#FFFFFF` | Cards and panels. |
| Ink | `#191919` | Text and the logo. |
| Body | `#55534E` | Longer text. |
| Ember | `#FF8A3D` | The accent: chart bars, the footprint, highlights. |
| Rust | `#B34A0B` | Links and orange text, where Ember would be too light to read. |
| Line | `#E4E3DE` | Borders and dividers. |

Ink on Paper has a contrast of 16 to 1, Body on Paper 7 to 1 and Rust on Paper 4.9 to 1. Ember is for shapes, not text, on light backgrounds; Ember buttons use Ink text.

## Type

- **Logo:** the wordmark is drawn as outlines in the SVG files. Use the files instead of retyping it.
- **Headings:** Instrument Serif.
- **Everything else you read:** Instrument Sans.
- **Numbers and codes:** JetBrains Mono.

All are free under the SIL Open Font Licence and ship in [`site/fonts`](../site/fonts).

## Logo rules

- Leave clear space around the logo at least half the symbol's height on every side.
- Smallest size: 96 pixels wide for the full logo, 20 pixels for the symbol.
- Use the main files on light backgrounds and the `-on-dark` files on dark ones. Don't put the logo on busy photos.
- Don't stretch, rotate, recolour, add shadows or outlines, or rearrange the symbol and the name.

## Voice

Calm and plain, like a friendly editor. Say what readers did, not what tracking found: "214 people read Pricing this week. 61 got to the end."

## Using the name and logo

The code is released under the MIT licence, but the Footfall name and logo identify this project. You're welcome to use them to point to Footfall, for example in an article, a tutorial or a link to this repository. Please don't use them as the name or logo of your own product, a fork you publish, or a hosted service, and don't suggest that Footfall or Aman Dudeja endorses something it doesn't. If you publish your own version, give it its own name.
