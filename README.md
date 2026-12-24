<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/aspectarus-logo-horizontal-light.svg">
    <img src="assets/brand/aspectarus-logo-horizontal.svg" alt="Aspectarus" width="320">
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
To link projects in the same repo, use a relative path without a `revision`, as the
[demo collection](https://github.com/swormald/aspectarus-project-demo) does.

### Checks

The same checks run in your repo's CI and in the app when it loads a repo:

| Check | CI | App |
|---|---|---|
| The manifest matches the manifest schema | ✓ | ✓ |
| Each record matches the schema of its format | ✓ | ✓ |
| Pinned repos exist and have the expected UUID and type | ✓ | ✓ |
| The db provides a format the viewer accepts | | ✓ |
| Entrypoint files exist, ids are unique, and `data/` is under 200 MB | ✓ | |

The template's workflow validates and publishes your repo in one step:

```yaml
jobs:
  publish:
    uses: swormald/aspectarus/.github/workflows/publish.yml@v1
```

To only validate, add `- uses: swormald/aspectarus/scripts/validate@v1` after `actions/checkout`.

## Develop this app

```sh
npm ci
npm run dev
npm run build
npm run validate -- ../some-repo   # the CI check, on a local checkout
```

Node 20 or newer is required.

| Folder | Contents |
|---|---|
| `apps/web` | The app |
| `libs/aspectarus-core` | The manifest schema, validator and loader, shared by the app and CI |
| `scripts/validate`, `.github/workflows/publish.yml` | The check and the publish workflow other repos call |
| `assets/brand` | Logos |

`apps/web/lock.json` pins the home project, the demos and the four viewers the app
includes. `npm run dev` and `npm run build` download the viewer source from those pins
into `src/viewers/`. To release a change in another repo, push it, move the pin in the
project that uses it, then move the project's or viewer's pin in `lock.json`.

The app always runs its own copy of a viewer, so a project keeps working when the app
moves to a newer version of that viewer.

When you change `libs/aspectarus-core`, `scripts/validate` or `publish.yml`, move the `v1` tag
to the new commit. Every repo's CI uses that tag.

### Linking a model to stats

A model with `format: "aspectarus.glb-parts.v1"` has a `parts.json` that maps a UUID to
each named node in the GLB. The app joins `partId` in a stats db to `id` in `parts.json`.
Keep the UUID when you update a mesh.

### Stable links

`manifest.json` can be replaced by a redirect: `repoType: "redirect"` and a `target` with
the `id`, `repoType`, `revision` and `manifest` of a pinned repo.
[Example](https://swormald.github.io/aspectarus-3d-human-body/heart/latest.json)
