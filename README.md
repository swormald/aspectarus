<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/aspectarus-logo-horizontal-light.svg">
    <img src="assets/brand/aspectarus-logo-horizontal.svg" alt="Aspectarus" width="320">
  </picture>
</h1>

Aspectarus finds and opens dbs, viewers and apps that anyone can publish from their own GitHub repo.

[Open Aspectarus](https://swormald.github.io/aspectarus/) · [Start from the template](https://github.com/swormald/aspectarus-template)

## Publish your own repo

An Aspectarus repo is a public GitHub repo with a `manifest.json` at its root.
Nobody has to approve it:

1. Create a repo from the [template](https://github.com/swormald/aspectarus-template)
   and delete the folders you don't need.
2. Put a new UUID in `id` (run `uuidgen`). Keep it forever, even if the repo moves.
3. Push. The `validate` step in the workflow tells you what to fix.
4. Add the GitHub topic `aspectarus-repo`. The repo appears in the
   [directory](https://swormald.github.io/aspectarus/) within a day.

### Folders

A repo has any of a db, a viewer and an app, each in its own folder, and can have a file of links:

```text
aspectarus-<kind>-<name>/
├── manifest.json
├── README.md
├── LICENSE
├── references.json
├── .github/workflows/publish.yml
├── db/       records.json, schemas/
├── viewer/   viewer.js, style.css, preview.jpg, icon.svg
└── app/      index.html, app.js, style.css
```

| Folder | What it does | What it may use |
|---|---|---|
| `db/` | Holds data, up to 200 MB. No code. | Nothing |
| `viewer/` | Shows data. Never loads or changes records itself. | The formats it accepts |
| `app/` | Combines viewers with logic that changes state | Any db or viewer, in the repo or in `uses` |
| `references.json` | Links places in dbs, viewers and apps | Anything in the repo or in `uses` |

A repo that copies files from another Aspectarus repo keeps that repo's license: GPL-3.0 for
this repo, the template, viewers and apps, and CC BY-SA 4.0 for dbs.

Name the repo after its main job: `aspectarus-db-…`, `aspectarus-viewer-…` or `aspectarus-app-…`.
The name is only for people. The software reads the manifest.

### Manifest

```json
{
  "$schema": "https://swormald.github.io/aspectarus/schema/v1/manifest.schema.json",
  "schemaVersion": 1,
  "id": "7d0f7c1e-3f0b-4c55-9a53-0f6a5a1f1c11",
  "name": "Soil map",
  "db": {
    "records": "db/records.json",
    "provides": { "alice.soil-samples.v1": "db/schemas/soil-samples.v1.schema.json" }
  },
  "viewers": {
    "bars": {
      "name": "Bars",
      "preview": "viewer/preview.jpg",
      "module": "viewer/viewer.js",
      "stylesheet": "viewer/style.css",
      "accepts": { "alice.soil-samples.v1": "db/schemas/soil-samples.v1.schema.json" }
    }
  },
  "app": { "home": "app/index.html" },
  "references": "references.json",
  "uses": {
    "globe": {
      "id": "<the id in that repo's manifest>",
      "revision": "<full commit SHA>",
      "manifest": "https://raw.githubusercontent.com/<owner>/<repo>/<full commit SHA>/manifest.json"
    }
  }
}
```

Include `db`, `viewers`, `app` and `references` only if the repo has them. The
[manifest schema](libs/aspectarus-core/schema/v1/manifest.schema.json) describes every
field, and `$schema` gives you autocomplete in most editors. A repo in `uses` is pinned
to one commit, so an update to it can't change your app until you move the pin.

### Formats

A format connects a db to a viewer. Anyone can define one:

- **Name:** `publisher.name.vN`, where `publisher` is your GitHub account. A breaking
  change gets a new `vN`.
- **Definition:** a [JSON Schema](https://json-schema.org) that describes **one record**.
- **Use:** a db lists it in `provides` and a viewer in `accepts`, with the path of the schema.
  To use another repo's format, link to its schema at a full commit SHA.

`records.json` is one JSON array. Every record has a unique `id`. Links to files are
relative to `records.json`.

### Sidebar

Aspectarus has one sidebar for every db: the records, a search, and the details of the selected record. Dbs,
viewers and apps have no code for it. A record is called by its `name`, `title` or `label`. If it has
`parts`, a list of `{ id, label }`, they are under it in the list.

A db can say in its manifest which fields to show. Without that, the details show them all:

```json
"db": {
  "note": ["authors", "year"],
  "details": { "authors": "Authors", "year": "Year", "source.license": "License" }
}
```

`note` is the line under each name in the list. `details` gives the fields in order, each with a label.
`source.license` is the field `license` in `source`.

### Viewers

`viewer.js` is one self-contained ES module:

```js
export function mount(container, { url, data, selected, part, view, onSelect, onView }) {
  // url:      the address of viewer.js. Use it to load other files in viewer/.
  // data:     [{ format, url, records }], one for each format. File links are relative to url.
  // selected: the id of the record to mark at the start, if there is one.
  // view:     where to start, if there is a place to return to.
  // part:     the id of the part of that record to mark, if there is one.
  // onSelect: call it with the id of a record, and maybe of a part, when the user picks one. A viewer that
  //           always shows a record also calls it at the start, if it wasn't told which.
  // onView:   call it with { zoom, ... } when the view moves, and once before mount returns. Every
  //           viewer that zooms has to, so scrolling on can lead to the next place.
  return {
    // Gets only the fields that changed. Move to the selected record; null clears the selection.
    update({ data, selected, part, view }) {},
  };
}
```

`zoom` goes from 0, all the way out, to 1, all the way in. `marks` can name the steps in between, such as
`['World', 'Country', 'City']`. Set `aria-busy` on a part that is loading, so scrolling over it waits. A view can have more fields. Viewers that use
the same ones can take over from each other at the same place: maps use `lat` and `lng`.

A repo can have several viewers, each with its own name under `viewers`. They can share a module and
differ only in their stylesheet. Each has a **preview**, a picture that introduces it (JPG, PNG or WebP,
about 640 × 480, with the subject in the middle). The directory and the callouts that lead to the viewer show it.

A viewer always runs in a sandboxed frame. It can't reach the page, its cookies or its
storage, so it's safe to open one from anybody. If it needs npm packages, bundle them into
`viewer.js` with `npm run build` and commit the result. To try one, see
[Try it locally](#try-it-locally).

The frame has the Aspectarus **theme**: the font, and CSS variables for the look that all repos share, such
as `--ink`, `--paper`, `--fill`, `--mark`, `--hatch` and `--canvas`.
[theme.css](libs/aspectarus-core/theme/theme.css) explains each one. Pages, such as an app, link to
`https://swormald.github.io/aspectarus/v1/theme.css`. In a viewer that doesn't zoom, `--inset-left`
and `--inset-right` are the space that callouts take. Use them as padding.

### Apps

An app is a web page of its own. It opens a **stage**, which shows a place with the sidebar, the ruler and the
callouts, and can add its own logic around it:

```js
import { openManifest, openStage } from 'https://swormald.github.io/aspectarus/v1/core.js';

const repo = await openManifest(new URL('../manifest.json', document.baseURI));
const stage = await openStage(document.querySelector('#stage'), repo, {
  place: { dbs: ['sites'], viewer: 'globe/light' },
  header: document.querySelector('header'),        // optional, for the top of the sidebar
  onChange: ({ place, records, search }) => { /* update the rest of the page */ },
});
stage.go({ record: 'raleigh' });                   // move: give only the fields that change
stage.filter(record => record.type === 'Clinic');  // show some of the records
```

`sites` and `globe` are names from `uses`, `globe/light` is the viewer `light` in `globe`, and `self` is
the repo itself. Without a `place`, the stage starts where the first link does. In a place without a `viewer`,
the records are in a table.

### References

`references.json` is a list of links. Each one goes **from** one place **to** another:

```json
[
  { "id": "body-to-heart", "relation": "zoomIn",
    "from": { "dbs": ["body"], "viewer": "model/model", "record": "full-body", "part": "heart" },
    "to": { "dbs": ["body"], "viewer": "model/model", "record": "heart-model" } },
  { "id": "heart-to-body", "relation": "zoomOut",
    "from": { "dbs": ["body"], "viewer": "model/model", "record": "heart-model" },
    "to": { "dbs": ["body"], "viewer": "model/model", "record": "full-body", "part": "heart" } }
]
```

| `relation` | Way back | Moves |
|---|---|---|
| `zoomIn` | `zoomOut` | Into something, and out again |
| `next` | `previous` | One step, to another record or another db |
| `similarTo` | `similarTo` | To a similar db, viewer or app |

- **Names:** the same as in an app. They only have meaning in this repo: the `id` in `uses` is what
  identifies a repo everywhere.
- **`dbs`:** list several to show them together.
- **`record`:** an id, or `*` for any record. In `to`, `*` is the same record, and `+1` and `-1`
  are the next and previous record in the db. Leave it out to link a whole db.
- **Way back:** write it as its own link. The validator warns when it's missing.
- **`similarTo`:** has only `dbs`, only `viewer` or only `app`, the same one on both sides.

If several links match, the closest wins: a part, then a record, then `*`, then the whole db.

Only the stage reads links, so apps and viewers never have to. It shows a numbered callout for each one:

- **Zoom out** and **zoom in** on the right, above and below a ruler that shows how far the view is zoomed and
  moves it. Zoom-out callouts appear once the view is all the way out, and zoom-in callouts once it's all the
  way in. Scrolling stops there. After a pause, scrolling on opens the first callout, the one by the ruler.
  Scrolling over the callouts goes round them, and a click opens the marked one. At most three show at each end.
  A viewer that doesn't zoom has no ruler and always shows both. Over text that scrolls, going on up from
  the top leads out, and down from the bottom leads in.
- **Swap**, **previous** and **next** on the left. A swap keeps the selected record and the view.

### Publishing

```yaml
jobs:
  publish:
    uses: swormald/aspectarus/.github/workflows/publish.yml@v1
```

This validates the repo and publishes its files on GitHub Pages. The home page is `app/`,
else a page about the repo that links to it in Aspectarus. To only validate, use `swormald/aspectarus/scripts/validate@v1`.

| Check | CI | On load |
|---|---|---|
| The manifest matches the manifest schema | ✓ | ✓ |
| Each record matches the schema of its format | ✓ | ✓ |
| Repos in `uses` exist and have the expected id | ✓ | ✓ |
| The viewer accepts a format the db provides | | ✓ |
| Links in `references.json` name repos, records and parts that exist | ✓ | |
| Files exist, ids are unique, `db/` has no code, `viewer.js` is self-contained | ✓ | |

### Try it locally

Serve the repo, with permission for other pages to read it, and open its manifest in Aspectarus:

```sh
npx serve --cors
```

`https://swormald.github.io/aspectarus/?repo=http://localhost:3000/manifest.json`

A viewer shows records from the same repo, or else from a db in the directory. If port 3000 is
taken, `serve` prints another one. The browser can ask whether the page may reach your computer. An app also opens by itself, at `http://localhost:3000/app/`.

## Rules

- **Only Aspectarus runs viewers,** and only it has the sidebar, the ruler and the callouts. An app shows viewers
  on Aspectarus's stage. A viewer only draws the data, with at most a few tools on top.
- **No redirects or compatibility code.** When something is renamed, moved or changed,
  update everything that uses it and delete the old version. Don't leave redirects,
  aliases, stub repos or fallbacks for old formats.
- **This repo doesn't name the repos that depend on it.** It finds them by topic.

## Develop this repo

```sh
npm ci
npm run dev                        # then open http://localhost:8000/app/
npm run validate -- ../some-repo   # the CI check, on a local checkout
```

Node 24 is required.

| Folder | Contents |
|---|---|
| `app` | The page that lists and opens repos |
| `libs/aspectarus-core` | The schemas, loader, viewer sandbox, stage and sidebar, published as `v1/core.js` |
| `scripts` | The CI steps other repos use, and the script that writes `directory.json` |
| `assets/brand` | Logos |

After a change to `libs/`, `scripts/` or `publish.yml`, move the `v1` tag to the new
commit. Every repo's CI uses that tag.

## License

[GPL-3.0](LICENSE). A repo that copies this code must use the same license.

The theme includes [IBM Plex Mono](https://github.com/IBM/plex), under the
[SIL Open Font License](libs/aspectarus-core/theme/FONT-LICENSE).
