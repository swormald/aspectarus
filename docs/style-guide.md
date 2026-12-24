# Longevity Map style guide

Longevity Map uses modernist editorial design for an interactive atlas. Oversized type, thin rules, simple geometry, and open space give the globe and the selected site clear roles. IKONY’s documentary pairs a near-monochrome field with deliberate accents and bold type. Longevity Map applies that approach with warm off-white, sage, amber, and dark brown. [IKONY chapter one](https://www.ikony.tv/#/chapter1) · [Slowrat design case study](https://slowrat.com/work/ikony)

## Logo

The mark is three frames on one centre: portrait, square and landscape. Each frame is folded on its diagonal, with the shaded half 12% darker than the lit half. Portrait is amber (`#FA9631`), square is sand (`#E3C090`), and landscape is green (`#597659`). The wordmark is Archivo Bold with `-0.035em` tracking, converted to outlines. Files are in [`assets/brand/`](../assets/brand/).

- Use `aspectarus-logo-horizontal.svg` on light backgrounds and `aspectarus-logo-horizontal-light.svg` on dark ones. Use the stacked versions where width is tight.
- Use `aspectarus-app-icon.svg`, the mark on an off-white tile, for the favicon and app icons. On the green panel and in browser tabs the tile keeps the green landscape frame visible.
- Keep clear space of at least one bar width (a quarter of the mark's width) around the mark. Don't recolour single frames or add effects.

## Typography and layout

- Use Archivo Variable throughout. Preserve site names’ capitalization. Balance multi-line site headings and allow unusually long words and links to wrap.
- Set body copy at `1rem` with `1.5` line height. Use `0.875rem` for labels and attribution. Reserve uppercase for field labels. Cap specification text at `36ch`.
- Use a shared horizontal gutter of `clamp(1rem, 2.4vw, 2rem)` for the map controls and details panel. Use `0.5rem`, `1rem`, `1.5rem`, and `2rem` for recurring gaps and insets. Separate specification groups with thin rules.
- Give the globe about four fifths of the desktop layout, with the details panel filling the left column from top to bottom. Use the app favicon as the repository link at the top left of the panel. Align Open repo to the right in the same row. At `720px` and below, show the panel as a compact bottom banner. Tapping the site name or selecting a map marker opens the panel to half the viewport height. The cream list scrolls independently above the full-width green information area. Limit the list to vertical scrolling and keep soft shadows in the same cream as the viewer at its top and bottom edges. Keep the entry cards green. In the mobile drawer, the chevron opens and closes the list and card. Keep record references in the card and model or map attribution in the footer. Keep the keyboard focus ring visible.

The spacing and reading-width rules draw on published grid and typography guidance. [IBM Carbon 2x Grid](https://www.carbondesignsystem.com/building-blocks/foundations/2x-grid/guidelines) · [USWDS Typography](https://designsystem.digital.gov/components/typography/)

## Core colors

| Core color | Hex | Use |
| --- | --- | --- |
| Sage green | `#93C193` | Details panel and landing-page link background |
| Warm off-white | `#F6F5F0` | Map backdrop, ocean, and static landing-page background |
| Amber | `#C87620` | Landing-page focus ring |
| Dark brown | `#453724` | Primary text and translucent shadows |

Keep the backdrop off-white. Define the globe’s edge with its halo. Start the translucent green (`#597659`) halo at the globe’s rim and fade it to transparent over `4.5rem`. Size the halo with the globe as it zooms. Cast the details panel’s brown shadow rightward onto the map on desktop and upward across the seam on mobile.

## Palette ramps

Each row runs from lightest to darkest.

| Ramp | Lightest | | | | | | Darkest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Green | `#BBE7BA` | `#93C193` | `#749974` | `#597659` | `#3D523D` | `#212E21` | `#080E08` |
| Warm neutral | `#F6F5F0` | `#D1CEBF` | `#AAA89B` | `#88867C` | `#65635B` | `#41403A` | `#201F1C` |
| Amber | `#FCCEA9` | `#FA9631` | `#C87620` | `#9B5A16` | `#6D3E0C` | `#3F2104` | `#150801` |
| Brown | `#F6ECDE` | `#E3C090` | `#BC9A6C` | `#967A55` | `#6E593C` | `#453724` | `#20180E` |
| Cool neutral | `#EDEFF0` | `#C2C9CC` | `#9BA3A8` | `#7B8285` | `#595F61` | `#383B3D` | `#191B1C` |

## Map states and motion

- Fill land with dark green (`#3D523D`). Draw country borders in solid light sage (`#BBE7BA`) and state and province borders in dashed sage (`#93C193`). Keep both visually distinct from the thin, solid white road lines.
- Draw roads as thin, translucent white lines. Show motorways and trunk roads at regional zoom, then brighten the lines and add major arterials at closer zoom. Load visible tiles from OpenFreeMap and keep linked map-data credits visible at the bottom of the green panel, including when the mobile banner is collapsed. Keep roads and place labels below the orange site markers. [OpenFreeMap attribution](https://github.com/hyperknot/openfreemap#attribution) · [OpenStreetMap attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)
- Show cities at regional zoom, towns closer in, and smaller place names at neighborhood zoom. Reveal the globe and its halo together after loading, with three hopping dots on the off-white canvas in the meantime.
- Fill map site dots with orange (`#FA9631`) and use a dark amber edge (`#6D3E0C`). Use a larger dot for the selected site and an off-white ring on hover.
- Set sidebar text in white (`#FFFFFF`) on the same dark green as the land (`#3D523D`). Keep links underlined. Show keyboard focus with a dark amber outline and an off-white gap so it reads on both surfaces.
- Rotate slowly leftward by default when reduced motion is off. Use an unboxed dark green play/pause control at the top right of the map. Dragging, zooming, or selecting a site pauses rotation until the user presses Play. Site selection centers the map at neighborhood zoom in 650 ms, or instantly when reduced motion is preferred. [W3C Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide)
- Scale zoom steps with the camera’s clearance above the map. Keep wheel zoom centered at close range and cap large scroll inputs before they can skip past that range. Keep markers and roads on the same globe radius at every zoom level. [Cesium community discussion on wheel zoom](https://community.cesium.com/t/trying-to-understand-cesium-souce-code-handling-mouse-wheel-zoom/33736)
