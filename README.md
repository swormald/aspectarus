<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/aspectarus-logo-horizontal-light.svg">
    <img src="brand/aspectarus-logo-horizontal.svg" alt="Aspectarus" width="320">
  </picture>
</h1>

An interactive globe of longevity clinics, companies, and research centers.

[Style guide](docs/style-guide.md)

[Directory criteria](docs/directory.md) · [Repo types and structure](docs/repo-types.md)

## Repository chain

The app opens a pinned project manifest. That project references the
institution shard, the Earth geometry, and the viewer by UUID and commit.

| Repo | Owns | Minimal site |
|---|---|---|
| This repo | App shell, project loader, sidebar | Vite build in `apps/web/dist` |
| `../aspectarus-project-longevity-map` | Project and dependency pins | `site/index.html` |
| `../aspectarus-db-longevity-research-sites` | Institution and site records | `site/index.html` |
| `../aspectarus-3d-earth` | Earth geometry and attribution | `site/index.html` |
| `../aspectarus-viewer-3d-globe` | Renderer and standalone demo | Vite build in `dist` |

## Develop and publish

```sh
npm ci
npm run dev
npm run build
```

The repo is an npm workspace. `apps/web` is the app; `libs/` holds the shared
code it imports, each library depending only on those above it:

| Library | Contents |
|---|---|
| `@aspectarus/core` | Manifests, pinned references, URLs (including old `aspectaris` links), formats, `project.json` parsing |
| `@aspectarus/db` | Loaders for site shards and Earth geometry |
| `@aspectarus/viewer` | Matching pinned viewers to registered ones, format checks |
| `@aspectarus/app` | Loading a project for the viewer revisions an app supports, app links |

Click **Open repo** in the live app and paste an Aspectarus GitHub repo URL,
Pages URL, or direct manifest URL. The public manifest is `manifest.json`.
Individual companion sites publish themselves through GitHub Actions.

The live landing map loads a commit-pinned configuration from the project
repo. The configuration pins its database, Earth assets, and registered
viewer. The browser fetches the data and geometry from those companion
commits. A direct database link opens a searchable table with a globe view.
The viewer implementation ships with the app, and pasted links cannot install
new viewer code.

To update the default release, publish the companion commits, update the
project’s pins, and update `live` in `apps/web/project-lock.json`. When the
viewer changes, run `bash apps/web/scripts/sync-globe-viewer.sh` to export the
registered viewer source from the sibling checkout before building. The build
validates the live project's pinned site records against
`data/sites.schema.json`. For new repos, use the
[repo structure guide](docs/repo-types.md).

Each site retains its old ID as `legacyId` and points to its institution via
`institutionId`. Edit the snapshot in the shard repo. Recognized chains
share an institution UUID; other records initially have their own
institution entry pending curation.

## Body stats demo

Start the app locally, choose **Open repo**, then **Open the schematic body stats demo**.
Drag to orbit, scroll to zoom, and select a mesh or use the part picker to see
synthetic metrics. The longevity globe remains the default project.

The demo uses the same launcher and pinned manifest references as the map.
It introduces a model viewer, a schematic GLB, and a stats shard.

| Companion checkout | Public payload |
|---|---|
| `../aspectarus-project-body-demo` | Project manifest with `renderer: "glb-parts-v1"` and pinned object, viewer, and shard references |
| `../aspectarus-3d-human-body` | Self-contained GLB and `parts.json`, mapping each stable UUID to a unique named model node |
| `../aspectarus-db-body-part-stats` | `stats.json` with one record per part UUID, a label, and numeric metrics with optional units |
| `../aspectarus-viewer-3d-model` | Generic Three.js model renderer and standalone browser demo |

The model object declares `format: "glb-parts-v1"`. The shard declares
`provides: ["aspectarus.part-stats.v1"]`, matching the viewer's `accepts`.
The app joins `stats[].partId` to `parts[].id`. Keep the UUID when updating a
mesh and update its node mapping if the node is renamed. A model can have
parts without data. Duplicate records and stats for unknown parts fail when
opening the project. The GLB must embed its buffers and images.

The app, locally and published, opens the pinned public project in
`liveProject` in `apps/web/model-lock.json`, which resolves to the companion
repos on GitHub. When the renderer changes, run
`bash apps/web/scripts/sync-model-renderer.sh` to export it from the sibling
checkout.

The schematic demo’s stats are synthetic. The separate Body Project opens the full-body reference model and links to the Heart Project. A research atlas would
need a licensed anatomical model, curated anatomy identifiers, sourced
measurements or condition associations, and support for larger assets.

### Stable model links

An optional `latest.json` can declare `repoType: "redirect"` and a target
with the expected type, UUID, full commit SHA, and manifest URL. Pass this
link through **Open repo**. Aspectarus follows one hop, checks the pinned
target, and resolves asset paths from the target manifest. A project can
continue to pin a concrete manifest directly.

[Heart model redirect](https://swormald.github.io/aspectarus-3d-human-body/heart/latest.json)

## Publications

Open the [publication catalog](https://swormald.github.io/aspectarus-db-publications/) or paste its repo URL into the launcher to search citations and open available PDFs.
