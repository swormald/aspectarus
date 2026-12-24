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

A repo has any of three components, each in its own folder:

```text
aspectarus-<kind>-<name>/
├── manifest.json
├── README.md
├── LICENSE
├── .github/workflows/publish.yml
├── db/       records.json, schemas/
├── viewer/   viewer.js, style.css, icon.svg, index.html
└── app/      index.html, app.js, style.css
```

| Folder | What it does | What it may use |
|---|---|---|
| `db/` | Holds data, up to 200 MB. No code. | Nothing |
| `viewer/` | Shows data. Never loads or changes records itself. | The formats it accepts |
| `app/` | Combines viewers with logic that changes state | Any db or viewer, in the repo or in `uses` |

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
  "viewer": {
    "module": "viewer/viewer.js",
    "stylesheet": "viewer/style.css",
    "icon": "viewer/icon.svg",
    "accepts": { "alice.soil-samples.v1": "db/schemas/soil-samples.v1.schema.json" }
  },
  "app": { "home": "app/index.html" },
  "uses": {
    "globe": {
      "id": "<the id in that repo's manifest>",
      "revision": "<full commit SHA>",
      "manifest": "https://raw.githubusercontent.com/<owner>/<repo>/<full commit SHA>/manifest.json"
    }
  }
}
```

Include `db`, `viewer` and `app` only if the repo has them. The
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

### Viewers

`viewer.js` is one self-contained ES module:

```js
export function mount(container, { url, data, selected, onSelect }) {
  // url:      the address of viewer.js. Use it to load other files in viewer/.
  // data:     [{ format, url, records }], one for each format. File links are relative to url.
  // selected: the id of the record to mark at the start, if there is one.
  // onSelect: call it with an id when the user picks a record.
  return {
    // Gets only the fields that changed. Move to the selected record; null clears the selection.
    update({ data, selected }) {},
  };
}
```

A viewer always runs in a sandboxed frame. It can't reach the page, its cookies or its
storage, so it's safe to open one from anybody. If it needs npm packages, bundle them into
`viewer.js` with `npm run build` and commit the result. `viewer/index.html` is a demo.

### Apps

An app is a normal web page. The shared library loads and checks everything it uses:

```js
import { createState, loadDb, mountViewer, openManifest, openUses }
  from 'https://swormald.github.io/aspectarus/v1/core.js';

const { globe, sites } = await openUses(await openManifest(new URL('../manifest.json', document.baseURI)));
const state = createState({ site: undefined });
const viewer = await mountViewer(document.querySelector('#map'), globe, {
  data: await loadDb(sites),
  onSelect: site => state.set({ site }),
});
state.subscribe(({ site }) => viewer.update({ selected: site }));
```

### Publishing

```yaml
jobs:
  publish:
    uses: swormald/aspectarus/.github/workflows/publish.yml@v1
```

This validates the repo and publishes its files on GitHub Pages. The home page is `app/`,
else the demo in `viewer/`, else a page about the db. Every repo therefore opens on its own
page and in Aspectarus. To only validate, use `swormald/aspectarus/scripts/validate@v1`.

| Check | CI | On load |
|---|---|---|
| The manifest matches the manifest schema | ✓ | ✓ |
| Each record matches the schema of its format | ✓ | ✓ |
| Repos in `uses` exist and have the expected id | ✓ | ✓ |
| The viewer accepts a format the db provides | | ✓ |
| Files exist, ids are unique, `db/` has no code, `viewer.js` is self-contained | ✓ | |

## Rules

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
| `libs/aspectarus-core` | The manifest schema, loader, viewer sandbox and state, published as `v1/core.js` |
| `scripts` | The CI steps other repos use, and the script that writes `directory.json` |
| `assets/brand` | Logos |

After a change to `libs/`, `scripts/` or `publish.yml`, move the `v1` tag to the new
commit. Every repo's CI uses that tag.

## License

[GPL-3.0](LICENSE). A repo that copies this code must use the same license.
