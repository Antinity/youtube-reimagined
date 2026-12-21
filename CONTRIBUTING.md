# Contributing to YouTube Reimagined

Thanks for helping improve YouTube Reimagined. For setup, running WXT, and testing changes, see the [development workflow](docs/development.md).

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/) with a scope and an imperative summary, for example:

```
fix(popup): restore focus after navigation
```

Keep each commit to one coherent change. Avoid vague messages such as `Bug Fixes`.

## Before you open a pull request

Run these commands in `extension/`. All three should pass:

```sh
npm run compile
npm test
npm run build
```

## Versions

Do not bump the extension version in a pull request. The maintainer bumps it once per release: a patch for fixes, refinements, and small additions, and a minor bump for substantial features.

Keep `extension/.output/` out of Git.

## Share a plugin or theme

To list a plugin or theme in the popup’s **Discover** page, add it under `community/` and run `npm run community:index` in `extension/`. See [Share a plugin or theme](docs/sharing.md) for the requirements and steps.

## New bundled plugins

Add new bundled plugins in `extension/plugins/` and add a row for them to the bundled plugins table in the [README](README.md).

## Plugin and settings docs

If your change adds or changes plugins, read [plugin development](docs/plugin-development.md) and the [module settings reference](docs/module-settings.md).
