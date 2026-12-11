# Releasing testify

Releases are staged on npm by CI, approved by a maintainer, and finalized into
a GitHub release. The workflows live in `release.yml` and
`finalize-release.yml`.

## One-time setup

Repository and npm settings that the workflows depend on:

- The GitHub repository must be public. npm provenance refuses private
  repositories.
- Create an `npm-publish` environment (repository **Settings → Environments**)
  and add the maintainers who should approve releases as required reviewers.
- Configure npm trusted publishing for `@epikodelabs/testify` on npmjs.com:
  **Trusted Publisher → GitHub Actions** with organization `epikodelabs`,
  repository `testify`, workflow `release.yml`, and environment `npm-publish`.
  The workflow authenticates through OIDC (`id-token: write`); no `NPM_TOKEN`
  secret is involved.

## Prepare the release

1. Bump the version in `package.json` and `package-lock.json`:

   ```sh
   npm version <version> --no-git-tag-version
   ```

2. Add a `## <version> - <date>` section to `CHANGELOG.md`. The release build
   fails when the heading for the released version is missing.

3. Verify locally:

   ```sh
   npm run verify:release
   node dist/testify/bin/testify --browser node
   ```

4. Commit and push to `main`.

## Tag and stage

```sh
git tag <version>
git push origin <version>
```

Pushing a semver tag (with or without a leading `v`) runs **release**:

1. **verify** checks that the tag matches the package version and is on the
   default branch, builds, runs the Node suite and the Chromium smoke test,
   packs the tarball, and records its checksum and integrity.
2. **stage** publishes the tarball to npm as a **staged** release with
   provenance and stores the build attestation. The version is not public yet.

Review the staged package with `npm stage list` and
`npm stage view <stage-id>`, then approve it with 2FA:

```sh
npm stage approve <stage-id>
```

Alternatively, approve it on npmjs.com under **Staged Packages**.

A manual dispatch of **release** without the `stage` input runs the same
verification as a build-only rehearsal. Dispatching it with `stage` checked
stages the selected tag.

## Finalize

Run **finalize-release** with:

- `tag` — the tag that was staged, for example `1.0.62`
- `run_id` — the ID of the **release** workflow run that staged the package

The workflow verifies that the run built the tag commit, that the published
registry bytes match the release artifact byte for byte, that registry
signatures and npm provenance are present, and that the build attestation is
valid. It then creates the GitHub release with the tarball, `SHA256SUMS`, and
the Sigstore attestation bundle.

## Scripts

The workflow steps are available locally:

- `node scripts/verify-release.mjs` — validates the manifest, lockfile,
  repository metadata, and tag/version match.
- `node scripts/prepare-release.mjs` — validates a packed tarball in
  `dist/release` after `npm pack ./dist/testify --pack-destination dist/release --json > dist/release/pack.json`.
- `node scripts/verify-registry.mjs --check-existing|--verify --version <version> --tarball <file>`
  — checks whether a version is already published, or waits for and verifies a
  published release.
