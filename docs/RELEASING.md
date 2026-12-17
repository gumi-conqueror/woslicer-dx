# Releasing

Run the commands from the repository root. Publishing needs push access to `dev`, `main` and tags.

## 1. Start the version

A feature version increments minor; a fix version increments patch. Before a final version, collaborators check prereleases: first `-alpha.N`, then `-beta.N`, then release candidates `-rc.N`, with N from 1.
After a release, start the next version with its first change, on the branch that goes into `dev`:

```sh
npm run version:prepare -- <version>
```

This sets `package.json`, the lockfile and a new first entry in both changelogs.

## 2. Record changes

Write each change under that entry in both changelogs, as AGENTS.md describes. A prerelease entry lists the changes since the previous prerelease. Before the first beta, the first release candidate and the final version, merge the earlier prerelease entries into one entry.

## 3. Take in the dependency updates

On the release day, merge each open Dependabot pull request into `dev` after its checks pass. The filter `is:pr is:open author:app/dependabot` on the pull request page finds them. If an update breaks something, fix it on the branch of the pull request, or close the pull request and give the reason. Then merge `dev` into your branch, so that `npm run verify` in step 4 checks the updates.

The checks of the pull request from `dev` to `main` fail while a Dependabot pull request is open. The release workflow fails while a Dependabot pull request from before the tagged commit is open.

## 4. Prepare the release

Run the command of step 1 again to set the date of the entry. Read the release notes with `node scripts/release-notes.mjs`. Commit `chore(release): prepare version <version>` and run `npm run verify`.

## 5. Merge into `dev` and `main`

1. Merge the branch into `dev` through a pull request.
2. Open a pull request from `dev` to `main` titled `chore(release): promote version <version>`. Merge it with a merge commit of the same subject.

## 6. Tag the merge commit

Tag right after the merge. The release workflow publishes the packages of the main build at the tagged commit, and those packages are kept for one day.

```sh
git fetch origin
git tag -a v<version> origin/main -m "woslicer-dx <version>"
git push origin v<version>
```

A prerelease becomes a GitHub prerelease, never Latest. A final version becomes Latest. Release candidates and final versions are deployed to the website; after an alpha or a beta, the website stays on the version that it has.

## 7. Check the release

- The release page lists the packages for every platform and the verification ZIP.
- For a release candidate or a final version, `https://woslicer-dx.pages.dev/build-info.json` shows the new version.

## If a step fails

| Failure                                   | Action                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A Dependabot check fails                  | Merge or close the listed pull requests as in step 3, then run the failed job again. If you merged one after the merge into `main`, promote `dev` again. If the release is unpublished, delete the tag (`git push --delete origin v<version>`) and tag the new merge commit. |
| The main build fails                      | Fix it through `dev` and `main`. If the release is unpublished, delete the tag (`git push --delete origin v<version>`) and any draft, then tag the new merge commit. For a prerelease, preparing the next prerelease number also works.                                      |
| The release waits longer than 90 minutes  | Rerun the release workflow after the main build has finished.                                                                                                                                                                                                                |
| Release artifacts expired (after one day) | Rerun all jobs of the main build at the tagged commit, then rerun the release workflow.                                                                                                                                                                                      |
| Publication fails                         | Rerun the failed jobs. A rerun completes an unpublished draft and only verifies a published release.                                                                                                                                                                         |
| The website deployment fails              | Fix the cause, then rerun that job. The release stays published.                                                                                                                                                                                                             |

Published releases are immutable. Do not move a published tag or recreate its release.
