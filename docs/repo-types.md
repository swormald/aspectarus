# Aspectarus repo types

Open a GitHub repo, Pages URL, or manifest in
[Aspectarus](https://swormald.github.io/aspectarus/). The app reads
`repoType` to select a view. A regular `manifest.json` contains
`schemaVersion: 1`, a stable UUID in `id`, `repoType`, and `entrypoints`.
The public manifest lives at the repo and Pages root. Relative entrypoints
resolve from the manifest URL.

`docs/` contains documentation. `site/` contains the source for the
standalone site, and is copied or built into the Pages deployment. The
main and standalone map apps use the existing Vite layout under `apps/web/`.

## App

**`repoType: "app"`**.

```text
aspectarus/
├── README.md
├── manifest.json
├── apps/web/
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── public/
│   └── src/
├── docs/
├── libs/
└── .github/workflows/deploy-pages.yml
```

The root manifest and `apps/web/` contain the
launcher, loaders, shared UI, and registered renderers. Vite publishes
`apps/web/dist/`. [App README](../README.md)

## Project

**`repoType: "project"`**.

```text
aspectarus-project-body-demo/
├── README.md
├── manifest.json
├── project/project.json
├── site/index.html
└── .github/workflows/deploy-pages.yml
```

`entrypoints.project` points to `project/project.json`. In the current
configuration format, `schemaVersion: 2` distinguishes the project
configuration from the repo manifest. A scene declares:

- `kind: "scene"`, `renderer`, and a pinned `viewer`.
- One pinned `model` reference. A different model is a different project.
- A named `shards` object. The viewer joins records to selections by ID.
- Optional `subprojects`, `parents`, and `projectLinks`. A link can have
  `from: { partId }` or `from: { shard, recordId }` to appear for
  a matching selection. Shard keys are local to the project.

A collection uses `kind: "collection"` and lists `projects` and
`subprojects` for navigation. The app loads a linked project when a user
opens it. It does not traverse the graph while loading a scene.

Pinned dependencies carry `id`, `repoType`, `revision`, and `manifest`.
A navigation link includes `name` and may use an unpinned manifest URL
when it should follow the current release. This is useful for parent links
where the parent already pins the child. Older project configurations
with a single object and a shard array still open. Older model-set pins
open one model per page load without a model picker.

[Demo collection](https://swormald.github.io/aspectarus-project-demo/project/project.json) ·
[Body configuration](https://swormald.github.io/aspectarus-project-body-demo/project/project.json) ·
[Heart configuration](https://swormald.github.io/aspectarus-project-heart/project/project.json) ·
[Longevity configuration](https://swormald.github.io/aspectarus-project-longevity-map/project/project.json)

## Database shard

**`repoType: "db-shard"`**.

```text
aspectarus-db-longevity-research-sites/
├── README.md
├── manifest.json
├── data/sites.json
├── site/
│   ├── index.html
│   └── favicon.svg
└── .github/
    ├── legacy-directory.py
    └── workflows/deploy-pages.yml
```

The root manifest declares a snapshot and its
format in `provides`. Data lives under `data/`. The longevity shard keeps
institution names and UUIDs alongside the sites in one snapshot. The
Pages workflow generates the old lookup paths for existing consumers.
The body shard joins stats by part UUID. The publication catalog uses
JSON Lines, a schema under `schemas/`, and a Data Package for its exports
and licensed copies.
[Longevity shard](https://github.com/swormald/aspectarus-db-longevity-research-sites#readme) ·
[Body stats](https://github.com/swormald/aspectarus-db-body-part-stats#readme) ·
[Publications](https://github.com/swormald/aspectarus-db-publications#readme)

## 3D viewer

**`repoType: "viewer-3d"`**.

```text
aspectarus-viewer-3d-model/
├── README.md
├── manifest.json
├── package.json
├── package-lock.json
├── vite.config.js
├── src/
│   ├── model-viewer.js
│   └── demo.js
├── site/
│   ├── index.html
│   └── public/
│       ├── manifest.json
│       ├── body.glb
│       └── parts.json
└── .github/workflows/deploy-pages.yml
```

A root manifest identifies the viewer and
the formats it accepts. `src/` contains reusable renderer code, and
`site/` contains the Vite demo and any demo assets. Aspectarus bundles
its registered renderers.
[Globe viewer](https://github.com/swormald/aspectarus-viewer-3d-globe#readme) ·
[Model viewer](https://github.com/swormald/aspectarus-viewer-3d-model#readme)

## Document viewer

**`repoType: "viewer-document"`**.

```text
aspectarus-viewer-pdf-db/
├── README.md
├── manifest.json
├── src/
│   ├── viewer.js
│   └── style.css
├── site/
│   └── index.html
└── .github/workflows/deploy-pages.yml
```

The PDF database viewer renders a gallery and emits a selection. The
individual PDF viewer renders the selected record, its source links, and
an optional PDF preview. Each repo declares the paper formats it accepts.
The app bundles both modules from the commit pins in
`apps/web/document-viewer-lock.json`.

A project with `kind: "document-collection"` declares pinned
`viewers.world`, `viewers.gallery`, `viewers.paper`,
`shards.organizations`, and `shards.publications`, plus the globe model
and initial camera. Only the world scope loads the globe model. The
gallery reads an index by organization UUID. The PDF viewer reads an
individual record by paper UUID.

[PDF database viewer](https://github.com/swormald/aspectarus-viewer-pdf-db) ·
[PDF viewer](https://github.com/swormald/aspectarus-viewer-pdf) ·
[OT project](https://github.com/swormald/aspectarus-project-ot-research)

## 3D object

**`repoType: "object-3d"`**.

```text
aspectarus-3d-human-body/
├── README.md
├── manifest.json
├── assets/
│   ├── body.glb
│   ├── parts.json
│   ├── heart/
│   └── full-body/
├── site/
│   ├── index.html
│   ├── heart/index.html
│   └── full-body/index.html
└── .github/workflows/deploy-pages.yml
```

The root manifest points to geometry under
`assets/` or to a versioned external URL. A selectable GLB declares
`format: "glb-parts-v1"` and supplies a part index mapping UUIDs to model
nodes. Include source attribution and licensing information when required.
[Earth assets](https://github.com/swormald/aspectarus-3d-earth#readme) ·
[Human body](https://github.com/swormald/aspectarus-3d-human-body#readme)

## Stable manifest links

```text
assets/heart/
├── latest.json
├── manifest.json
├── parts.json
└── attribution.json
```

A `latest.json` can declare `repoType: "redirect"` and link to a pinned
manifest by UUID, type, commit SHA, and URL. The app follows one hop and
resolves payload paths from the target. Project dependencies use concrete
pins. [Full-body example](https://swormald.github.io/aspectarus-3d-human-body/full-body/latest.json)
