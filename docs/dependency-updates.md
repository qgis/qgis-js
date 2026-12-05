# npm dependency update automation

This document covers `.github/workflows/update-deps.yml`, which keeps the
pnpm workspace's npm/JS dependencies current. It's separate from
[engine updates](engine-updates.md): the 5 engines (node, pnpm, emsdk, vcpkg,
qgis) need bespoke coordinated edits across non-npm files (submodule pins,
tarball hashes, an overlay port) that Dependabot/Renovate can't do -- that's
what `build/update/check.mjs`/`apply.mjs` exist for. Ordinary npm
dependencies don't have that problem: pnpm already understands the whole
10-package workspace (root, `packages/*`, `sites/*`, `docs/examples/*`)
natively, so this workflow is just `pnpm update --recursive --latest` plus
the same PR/build-dispatch shape the engine updates use.

## Flow

```
                       cron (nightly, offset from Update Engines)
                                      │
                            update-deps.yml
              pnpm update --recursive --latest --lockfile-only
                                      │
                       any diff? ──► no ──► done (no PR)
                                      │ yes
                  peter-evans/create-pull-request
                  branch: update/npm-deps   label: dependencies
                  (idempotent: re-runs update the existing PR in place)
                                      │
                  gh workflow run build.yml --ref update/npm-deps
                                      │
                          build.yml (full compile + package + dev-site build;
                          vcpkg binary caching means an npm-only change
                          rebuilds the C++/WASM side in minutes, unchanged)
                                      │
                              manual review & merge
```

## Scope: majors included, one PR for the whole workspace

`--latest` bumps package.json version ranges themselves, not just
lockfile-level resolution within existing ranges -- so this can and will pick
up breaking major-version changes (Vite, TypeScript, API Extractor,
Playwright, etc. are all devDependencies somewhere in the workspace). That's
a deliberate choice, not an oversight: unlike engines, there's no `track`
concept here to gate majors out automatically, so review before merging
matters more here than it does for an in-track engine bump. Auto-merge is not
enabled.

Everything lands in a single PR because `pnpm update -r` writes one shared
`pnpm-lock.yaml` for the whole workspace in one resolution pass -- there's no
clean way to split that into isolated per-package PRs the way
`update/<engine>` isolates each engine.

## `linkWorkspacePackages` vs. the examples

`docs/examples/*` intentionally depend on `qgis-js`/`@qgis-js/ol` via a real
npm version (e.g. `"4.2.2"`), not the `workspace:` protocol -- they're meant
to install standalone (StackBlitz, `npm install` outside this repo), where
`workspace:*` resolves to nothing. `linkWorkspacePackages: true` in
`pnpm-workspace.yaml` still links them to the local `packages/*` copy during
normal monorepo development, as long as the declared version is satisfied by
the local package's own `version` -- that's the whole point of using a real
version instead of the workspace protocol here.

Under pnpm 11 this had a catch: once pnpm recognized a declared range as
satisfied by a workspace sibling, `pnpm update -r` rewrote it to
`workspace:*` on _any_ run, with no flag to opt out.
`build/update/restore-example-pins.mjs` therefore runs after the update and
rewrites `workspace:*` back to the real version for just
`qgis-js`/`@qgis-js/ol` in the examples, reading the version from
`packages/qgis-js` / `packages/qgis-js-ol`'s own `package.json`. A final
plain `pnpm install` (**not** `update`, which would rewrite again) reconciles
`pnpm-lock.yaml` against the restored text. (Excluding `docs/examples/*` from
the update instead would have stopped their own `devDependencies` from being
bumped.)

**pnpm 12 no longer rewrites these pins** (checked 2026-12, with and without
`--latest`): the examples keep `"4.2.3"` and stay linked to the local
packages. The script is kept as a no-op safety net, so a regression shows up
as a restore in the workflow log rather than as broken StackBlitz examples.

## `minimumReleaseAge` and the dispatched build

pnpm's `minimumReleaseAge` (24h supply-chain delay) is enforced everywhere,
`update/npm-deps` included. Under pnpm 11 it was **verify-only**: `pnpm update
--latest` resolved same-day releases anyway, and the following `pnpm install`
rejected them (`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`). Because the nightly
update walks the whole transitive graph, that was the common case rather than
an exception, so the update ran with `--config.minimumReleaseAge=0` and
`build.yml` bypassed the policy for the `update/npm-deps` branch.

**pnpm 12 applies the policy during resolution:** `--latest` only picks
versions that are at least 24h old (e.g. vite 8.4.0 while 8.4.1 was a day
old), so the resulting lockfile passes verification. The bypass and the
`build.yml` carve-out are gone; a release that is too new is simply picked
up by a later nightly run. The one remaining bypass is the pnpm engine bump's
lockfile refresh in `update-engines.yml`, which records the freshly chosen
pnpm version itself.

## Why `--lockfile-only` in the workflow step

The update step itself never materializes `node_modules` or runs
`postinstall` (`./qgis-js.ts install`, the emsdk/vcpkg bootstrap) -- that
bootstrap is entirely unrelated to npm dependency content and would waste a
multi-GB toolchain download on every nightly run just to test a lockfile
change. Real validation (does `pnpm install` + `pnpm run build` actually
succeed with the new versions) happens when the dispatched `build.yml` run
does a full install on an isolated runner, which needs that bootstrap anyway
to compile.

## Not covered by this workflow

- **GitHub Actions version pins** (`uses: owner/action@version` in
  `.github/workflows/*.yml`) drift the same way npm deps do and aren't
  automated by anything here -- bump them by hand (last done 2026-12, all to
  their then-latest majors). `pnpm/action-setup` in particular has to keep up
  with pnpm majors: pnpm 12 support only arrived in v6.1.0. Third-party
  actions are pinned to a release tag where one exists;
  `pierotofy/set-swap-space` is pinned to a `master` commit SHA, since its only
  tag (v1.0, 2021) predates a fix the workflow relies on.
- **vcpkg overlay ports other than `qgis`** (`json-c`, `libspatialindex`,
  `gdal`, `libspatialite`, `qtbase` in `build/vcpkg-ports/`) are independently
  version-pinned C++ dependencies, not npm packages, so `pnpm update` doesn't
  touch them and they aren't in `engines.json` either. A vcpkg update leaves
  them at their old version. The pins are deliberate, not staleness:
  - `json-c` carries the `-DBUILD_APPS=OFF` workaround for the emsdk 5.0.7
    `-Werror` break, see [engine-updates.md](engine-updates.md) — though
    vcpkg's registry has since moved to json-c 0.19, which appears to have
    fixed the underlying issue upstream (the `strict_mode` variable the
    warning flagged as unused is now actually read); worth dropping the
    overlay once that's confirmed with a real compile.
  - `libspatialindex` is held below vcpkg's registry version (2.1+) because
    QGIS's own `CMakeLists.txt` hard-rejects it (`Cannot build QGIS using
libspatialindex >= 2.1`, see
    [libspatialindex#276](https://github.com/libspatialindex/libspatialindex/issues/276))
    — confirmed by an actual compile failure at `CMakeLists.txt:455`, not a
    wasm-specific concern. **Do not remove this overlay** without confirming
    QGIS has lifted that restriction; a 2026-09 attempt to remove it as
    apparently-redundant (its portfile has no other customization vs. the
    registry copy, which reads as "dead weight" if you don't check the
    version ceiling QGIS enforces) broke the build and had to be reverted.
  - `gdal` is a copy of the registry port plus `vsicurl-fetch.patch`, a
    `fetch`-based `/vsicurl/` handler (GDAL is built without curl). On a
    vcpkg update, copy the registry port again and add the patch back to
    `PATCHES` (marked `qgis-js:`); drop the overlay once the handler is
    upstream.
  - `libspatialite` is a copy of the registry port with these changes:
    - `vcpkg.json`: `proj` without default features (its `net` feature pulls
      in curl and OpenSSL) and no `libxml2` dependency
    - `portfile.cmake` (marked `qgis-js:`): no libxml2, no built-in EPSG
      dataset, and no `mod_spatialite` (in a static-only build it overwrites
      `libspatialite.a`, which leaves `spatialite_init_ex` undefined)

    Same procedure on a vcpkg update.

  - `qtbase` is a copy of the registry port (`port-version` bumped) with
    these changes in `portfile.cmake` (marked `qgis-js`):
    - `wasm-network-reply.patch`: `QNetworkReply` signals are delivered on the
      reply's own thread (QGIS connects to `finished()` only after `get()`
      returned, a fast response was lost and the request hung), fetches are
      closed on the main thread, and closed once done (Qt 6.11 leaked every
      response). Upstream in Qt `dev` (bcf4147964, 874872db00), expected in
      Qt 6.12.2.
    - `FEATURE_wasm_exceptions` and `FEATURE_wasm_jspi`, which qgis-js builds
      with anyway.

    Unlike the other overlays this one **must** be re-copied on every vcpkg
    update (re-apply both changes), since all other Qt modules move with the
    baseline. Drop it once the baseline ships a Qt with the fix; keep the two
    feature options then (e.g. via the triplet).

## Required repository setup

Shares `UPDATE_BOT_TOKEN` and the `build-qgis-js` branch protection check
with engine updates -- see [engine-updates.md](engine-updates.md#required-repository-setup),
nothing additional needed here.
