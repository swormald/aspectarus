<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/aspectarus-logo-horizontal-light.svg">
    <img src="brand/aspectarus-logo-horizontal.svg" alt="Aspectarus" width="320">
  </picture>
</h1>

An interactive globe of longevity clinics, companies, and research centers.

[Style guide](docs/style-guide.md)

[Directory criteria](docs/directory.md) · [Publish your own repo](#publish-your-own-repo)

## Publish your own repo

An Aspectarus repo is a public GitHub repo with a `manifest.json` at its root.
Nobody has to approve it:

1. Create a repo from the [template](https://github.com/swormald/aspectarus-template)
   and copy the example manifest for your repo type.
2. Put a new UUID in `id` (run `uuidgen`). Keep it forever, even if the repo moves.
3. Push. The `validate` step in the workflow tells you what to fix.
4. Add the GitHub topic `aspectarus-repo`. The repo appears in
   [directory.json](https://swormald.github.io/aspectarus/directory.json) within a day.

### Manifest

```json
{
  "$schema": "https://swormald.github.io/aspectarus/schema/v1/manifest.schema.json",
  "schemaVersion": 1,
  "id": "7d0f7c1e-3f0b-4c55-9a53-0f6a5a1f1c11",
  "repoType": "db-shard",
  "name": "Soil samples",
  "entrypoints": { "snapshot": "data/samples.json" },
  "provides": ["alice.soil-samples.v1"],
  "schemas": { "alice.soil-samples.v1": "schemas/soil-samples.v1.schema.json" }
}
```

The [manifest schema](libs/aspectarus-core/schema/v1/manifest.schema.json)
describes every field, and `$schema` gives you autocomplete in most editors.
Version 1 can gain optional fields, but a manifest that is valid today stays valid.

### Repo types

The app needs code for each type, so this list is fixed.

| `repoType` | Contains | Must declare | Example |
|---|---|---|---|
| `project` | `project/project.json`: which viewer, model and dbs to combine | `entrypoints.project` | [Longevity map](https://github.com/swormald/aspectarus-project-longevity-map) |
| `db-shard` | Data, up to 200 MB | `entrypoints.snapshot` or `.records`, `provides`, `schemas` | [Research sites](https://github.com/swormald/aspectarus-db-longevity-research-sites) |
| `viewer-3d` | Code that shows data on a 3D scene | `accepts`, `schemas` | [Globe](https://github.com/swormald/aspectarus-viewer-3d-globe) |
| `viewer-document` | Code that shows documents | `accepts`, `schemas` | [PDF viewer](https://github.com/swormald/aspectarus-viewer-pdf) |
| `object-3d` | Geometry, such as a GLB model | entrypoints for its files | [Human body](https://github.com/swormald/aspectarus-3d-human-body) |
| `app` | A website | `entrypoints.home` | This repo |

New viewers don't run in this app automatically: it only runs viewer code that it
ships with. Dbs, projects and 3D objects load from any repo.

### Formats

A format is what connects a db to a viewer. Anyone can define one:

- **Name:** `publisher.name.vN`, where `publisher` is your GitHub account, such as
  `alice.soil-samples.v1`. A breaking change gets a new `vN`.
- **Definition:** a [JSON Schema](https://json-schema.org) that describes **one record**,
  stored under `schemas/` in the db repo that defines the format.
- **Use:** a db lists the format in `provides` and a viewer in `accepts`. Both say where the
  schema is in `schemas`. To use another repo's format, link to its schema at a full commit SHA.

A db's `snapshot` is a `.json` array or a `.jsonl` file. `records` is a folder with one
`.json` file per record.

| Format | Defined in |
|---|---|
| `aspectarus.geo-sites.v1` | [Research sites](https://github.com/swormald/aspectarus-db-longevity-research-sites/tree/main/schemas) |
| `aspectarus.part-stats.v1` | [Body part stats](https://github.com/swormald/aspectarus-db-body-part-stats/tree/main/schemas) |
| `aspectarus.ot-organizations.v1` | [OT organizations](https://github.com/swormald/aspectarus-db-ot-organizations/tree/main/schemas) |
| `aspectarus.ot-papers.v1` | [OT publications](https://github.com/swormald/aspectarus-db-ot-publications/tree/main/schemas) |
| `aspectarus.publications.v1` | [Publications](https://github.com/swormald/aspectarus-db-publications/tree/main/schemas) |

### Projects

`project/project.json` has `schemaVersion: 2` and a `kind`: `scene` (one viewer, one model
and named `shards`), `collection` (a list of projects) or `document-collection` (a globe
that leads to papers). Every repo it loads is pinned:

```json
{
  "id": "4c313a31-28ab-5f57-bdfc-415df9143310",
  "repoType": "db-shard",
  "revision": "<full commit SHA>",
  "manifest": "https://raw.githubusercontent.com/<owner>/<repo>/<full commit SHA>/manifest.json"
}
```

An update to a repo therefore can't change your project until you move its pin.

### Checks

The same checks run in your repo's CI and in the app when it loads a repo:

| Check | CI | App |
|---|---|---|
| The manifest matches the manifest schema | ✓ | ✓ |
| Each record matches the schema of its format | ✓ | ✓ |
| Pinned repos exist and have the expected UUID and type | ✓ | ✓ |
| The db provides a format the viewer accepts | | ✓ |
| Entrypoint files exist, ids are unique, and `data/` is under 200 MB | ✓ | |

Add the CI check to any workflow, after `actions/checkout`:

```yaml
- uses: swormald/aspectarus/validate@v1
```

Manifests published before `schemas` existed still load; their records only get the
app's built-in checks.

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
| `@aspectarus/core` | The manifest schema and validator, manifests, pinned references, URLs (including old `aspectaris` links), formats, `project.json` parsing |
| `@aspectarus/db` | Record checks, loaders for site shards and Earth geometry |
| `@aspectarus/viewer` | Matching pinned viewers to registered ones, format checks |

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
registered viewer source from the sibling checkout before building.

`npm run validate -- ../some-repo` runs the CI check on a local checkout.
Node 20 or newer is required.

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

The model object declares `format: "aspectarus.glb-parts.v1"`. The shard declares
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
