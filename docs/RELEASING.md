# Releasing

Run the commands from the repository root. Publishing needs push access to `dev`, `main` and tags.

## 1. Start the version

A feature version increments minor; a fix version increments patch. Before a final version, collaborators check prereleases: first `-alpha.N`, then `-beta.N`, with N from 1.
After a release, start the next version with its first change, on the branch that goes into `dev`:

```sh
npm run version:prepare -- <version>
```

This sets `package.json`, the lockfile and a new first entry in both changelogs.

## 2. Record changes

Write each change under that entry in both changelogs, as AGENTS.md describes. An alpha or beta entry lists the changes since the previous prerelease. Before the first beta and before the final version, merge the earlier prerelease entries into one entry.

On the release day, run the command of step 1 again to set the date of the entry. Read the release notes with `node scripts/release-notes.mjs`. Commit `chore(release): prepare version <version>` and run `npm run verify`.

## 3. Merge into `dev` and `main`

1. Merge the branch into `dev` through a pull request.
2. Open a pull request from `dev` to `main` titled `chore(release): promote version <version>`. Merge it with a merge commit of the same subject.

## 4. Tag the merge commit

Tag right after the merge. The release workflow publishes the packages of the main build at the tagged commit, and those packages are kept for one day.

```sh
git fetch origin
git tag -a v<version> origin/main -m "woslicer-dx <version>"
git push origin v<version>
```

A prerelease becomes a GitHub prerelease, never Latest, and the website stays on the last final version. A final version becomes Latest and is deployed to the website.

## 5. Check the release

- The release page lists the packages for every platform and the verification ZIP.
- For a final version, `https://woslicer-dx.pages.dev/build-info.json` shows the new version.

## If a step fails

| Failure | Action |
| --- | --- |
| The main build fails | Fix it through `dev` and `main`. If the release is unpublished, delete the tag (`git push --delete origin v<version>`) and any draft, then tag the new merge commit. For a prerelease, preparing the next prerelease number also works. |
| The release waits longer than 90 minutes | Rerun the release workflow after the main build has finished. |
| Release artifacts expired (after one day) | Rerun all jobs of the main build at the tagged commit, then rerun the release workflow. |
| Publication fails | Rerun the failed jobs. A rerun completes an unpublished draft and only verifies a published release. |
| The website deployment fails | Fix the cause, then rerun that job. The release stays published. |

Published releases are immutable. Do not move a published tag or recreate its release.
