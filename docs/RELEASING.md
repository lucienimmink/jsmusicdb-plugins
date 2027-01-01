# Releasing, and the API spec

[← README](../README.md)

## Releasing

Every pull request runs [CI](../.github/workflows/ci.yml): it
validates, checks formatting, builds every plugin and keeps the zips as a
workflow artifact.
On main, the release workflow below does the checks. Only a change to the
code of the [player](../player/) builds and tests that, on Linux and Windows.

To publish a version, bump `version` in its `plugin.json` and push to `main`.
The [release workflow](../.github/workflows/release.yml) finds the versions that
have no release yet ([scripts/release.mjs](../scripts/release.mjs)). For each it:

- makes a release named `{id}@{version}`, with the zip,
- replaces `{id}.zip` in the [downloads](https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest), which always have the newest
  version of every plugin.

So a push with a new version is the release: there is no step after it. Hold back
the version, or the push, when it has to wait for a JSMusicDB release.

A change without a new version is not published. `pnpm release --dry-run` says
what is new; it needs the [GitHub CLI](https://cli.github.com).

## The API spec

The [node-mp3stream API spec](https://github.com/lucienimmink/node-mp3stream-openapi-spec)
is the single source of truth for node-mp3stream's API, plugins included
(from 6.1.0 on). It is a submodule in `api-spec/`, as in JSMusicDB and
node-mp3stream, and the server checks uploads against the same
`PluginManifest` schema in it. So `pnpm validate` reads the manifest schema
straight from `api-spec/openapi.yaml`; nothing in this repository keeps a
copy. It stops with an error when the submodule is missing or older than
6.1.0.

`schema/plugin.schema.json` is only for editors. It is not committed;
`pnpm install` writes it, and `pnpm schema` writes it again.

When the spec changes, move the submodule forward and commit that:

```sh
git submodule update --remote api-spec
pnpm schema
pnpm check
git commit -am "API spec x.y.z"
```
