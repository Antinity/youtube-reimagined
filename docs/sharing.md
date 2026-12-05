# Share a plugin or theme

The popup’s **Discover** page lists community plugins and themes. They live in the [`community/`](../community/) folder of this repository, and each one is reviewed before it is listed. To share yours, open a pull request that adds it, or send it through an issue form if you don’t use Git.

## What you can share

- **A plugin** is one self-contained `.js` file, the same file you would import from the popup. See [plugin development](plugin-development.md).
- **A theme** is one `.css` file with an `@layer yr-theme` metadata block. See [single-file themes](theme-development.md#single-file-themes). To share a theme folder, move the contents of `metadata.js` into that block.

Before you submit, import the file into the extension and test it on YouTube.

## Requirements

- **One file, self-contained.** Put all code in the one file. Plugins cannot import other files, and themes cannot load fonts, images, or other CSS.
- **A stable ID.** Use lowercase letters and digits separated by single hyphens, such as `calm-thumbnails`. The ID cannot match a bundled plugin or theme. Keep it unchanged in later versions, because installed copies and saved settings follow it.
- **A version.** Use `MAJOR.MINOR.PATCH`, such as `1.0.0`, and raise it with every update.
- **At least one author** in `authors`.
- **A license that allows redistribution.** Discover serves the file from this repository, so the license must let us copy and distribute it unchanged. Add a comment such as `// SPDX-License-Identifier: MIT` near the top of the file. A theme with a JSON header can use its `license` field instead.
- **Readable source.** No minified, obfuscated, or encoded code.
- **No remote code.** Don’t download and run code, inject remote scripts, or use `eval()` or `new Function()` on fetched text.
- **No tracking or data collection.** Don’t send browsing activity, YouTube data, or personal information anywhere. If a plugin must contact a service to work, say so in its description and explain why in your pull request.
- **No ads, affiliate links, or promotions.**
- **Size limits.** The module file can be up to 512 KB.
- **Do what the description says.** Keep the name and description accurate, and clean up everything on deactivation as described in the [lifecycle reference](plugin-development.md#lifecycle-reference).

## Add it with a pull request

1. Fork this repository and create a branch.
2. Add your file to a folder named after its ID.

   ```text
   community/
     plugins/<id>/plugin.js
     themes/<id>/theme.css
   ```

3. Optionally add one preview image to the same folder, named `preview.png`, `preview.jpg`, `preview.jpeg`, or `preview.webp`. Use a 4:3 image, such as 800×600, up to 1 MB and 4096 px per side. Discover shows a placeholder when there is no preview. Nothing else may go in the folder.
4. In `extension/`, run `npm ci` once, then run this command.

   ```sh
   npm run community:index
   ```

   It validates every community module with the same checks as the popup’s import and regenerates `community/index.json`. Fix any errors it lists and run it again. Don’t edit `index.json` by hand.

5. Commit your folder and the updated `index.json`, for example `feat(community): add calm-thumbnails`, and open a pull request. Complete the community section of the pull request checklist.

CI runs `npm run community:check`. It fails if a module is invalid or `index.json` does not match the committed files.

## Submit without Git

Open a [community submission](https://github.com/Antinity/youtube-reimagined/issues/new?template=community-submission.yml) issue. Fill in the form and attach your file or link to its source. A maintainer copies it into the catalog when it is accepted, so the file you send must already meet the requirements.

## Update a module

Change the file, raise `version`, and keep the same ID. Then run `npm run community:index` and open a pull request, or open a new submission issue that names the module you are updating. Only the original authors or someone they approve can update a module.

Once the change is merged, Discover offers the update to anyone with an older version installed. Their settings are kept. Changing the file without raising the version does not reach installed copies.

## Review and removal

Maintainers read every file before it is listed and may ask for changes. A submission can be declined if it duplicates a bundled feature, is too broad to review, or breaks the requirements.

Merged modules can be removed at any time, for example if they break, stop being maintained, or turn out to break the requirements. Removing a module stops it from appearing in Discover. It does not uninstall copies people already have. If you are an author and want your module removed, open an issue or a pull request that deletes its folder.

Reviews reduce risk but don’t guarantee safety. Plugins run with access to YouTube pages, so install only what you trust.

## Report a module

If a community module is broken, misleading, or harmful, open a [community module report](https://github.com/Antinity/youtube-reimagined/issues/new?template=community-report.yml). Include the module’s ID and what happened. For a security problem, say so in the report without posting exploit details, and a maintainer will follow up.
