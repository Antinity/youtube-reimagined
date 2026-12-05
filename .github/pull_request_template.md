## Summary

<!-- What does this change do, and why? -->

## How I tested

<!-- Steps you took, browsers used (Chrome, Firefox), and YouTube pages checked. -->

## Checklist

- [ ] Commit messages use Conventional Commits with a scope and an imperative summary.
- [ ] `npm run compile`, `npm test`, and `npm run build` pass in `extension/`.
- [ ] README and docs are updated if the change is user-facing.
- [ ] The extension version is not bumped in this PR (the maintainer bumps it per release).

## Community plugin or theme

<!-- Only for changes under community/. Delete this section otherwise. See docs/sharing.md. -->

- [ ] The module is one self-contained file in `community/plugins/<id>/` or `community/themes/<id>/`, with an optional 4:3 preview.
- [ ] Its `id` matches the folder name, and updates keep the ID and raise `version`.
- [ ] It names a license that allows redistribution, for example `// SPDX-License-Identifier: MIT`.
- [ ] The source is readable, and it does not load remote code, track people, collect data, or show ads.
- [ ] I installed it from this file and tested it on YouTube.
- [ ] I ran `npm run community:index` in `extension/` and committed the updated `community/index.json`.
