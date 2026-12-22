# Deploying to Vercel

Chennai Drive is a static Next.js export. There is no server, database or runtime secret. The one special part is the generated city: `public/world/generated` (about 53 MB) is git-ignored, so the workflow downloads it from a GitHub Release and checks its SHA-256 before building.

```
push / PR → verify (lint, types, tests, build) → fetch world data → vercel build → vercel deploy
```

Pull requests from this repository get a preview. Pushes to `main` go to production. Vercel's own Git builds are turned off in `vercel.json`, because they would publish a site without the city.

## One-time setup

1. **Create the Vercel project.** From the repository root:

   ```sh
   npx vercel@69.7.0 login
   npx vercel@69.7.0 link
   ```

   `link` writes `.vercel/project.json`, which holds `orgId` and `projectId`. The folder is git-ignored.

2. **Create a token** at <https://vercel.com/account/tokens>, scoped to the team that owns the project.

3. **Publish the world data.** The archive becomes public if the repository is public.

   ```sh
   node tools/world/bundle.mjs pack
   gh release create world-v1 data/raw/release/chennai-world.tar.gz --title "World data v1" --notes "Generated from OpenStreetMap (ODbL) and the sources in docs/ASSET_LICENSES.md."
   ```

4. **Add the secrets and variables.** `gh secret set` asks for each value, so nothing lands in shell history.

   ```sh
   gh secret set VERCEL_TOKEN
   gh secret set VERCEL_ORG_ID
   gh secret set VERCEL_PROJECT_ID
   gh variable set WORLD_DATA_TAG --body world-v1
   gh variable set WORLD_DATA_SHA256 --body <SHA-256 printed by pack>
   gh variable set VERCEL_ENABLED --body true
   ```

   The deploy job is skipped until `VERCEL_ENABLED` is `true`.

   Then deploy the current `main` with `gh workflow run ci.yml --ref main`, or use Run workflow on the Actions page.

5. **Optional approval gate.** In GitHub, open Settings → Environments → `production` and add required reviewers.

## Releasing

1. Open a pull request to `main` and wait for `verify` and the preview.
2. On the preview, check: `/play` loads the city, the map opens, "Chennai Central" takes you to the station, and the OpenStreetMap credit is visible.
3. Merge. Production deploys from `main`.

## Updating the city or models

Regenerate the data, run `pack`, and create a **new** tag such as `world-v2`. Then update `WORLD_DATA_TAG` and `WORLD_DATA_SHA256` and rerun the workflow. Never replace the file behind an old tag, because rollbacks need it. If code and data change together, keep the new data readable by the old code until the merge is live. Browsers may keep world files for up to a day.

## Rolling back

Run `npx vercel@69.7.0 rollback`, or choose an earlier deployment in the dashboard and promote it. Each deployment contains its own copy of the world, so data rolls back with it. Then revert the commit on `main`.

## Custom domain

Add it under Project → Settings → Domains and create the DNS record that Vercel shows. HTTPS is automatic.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Deploy job is skipped | `VERCEL_ENABLED` is not `true`, or the pull request comes from a fork |
| "Set WORLD_DATA_TAG…" | The two world variables are missing |
| "Checksum mismatch" | The variable and the release file differ. Compare with the output of `pack` |
| Site shows a plain coastal test track | It was deployed without world data. Deploy through the workflow |
| Upload rejected for size or file count | Compare your Vercel plan's limits with the world folder (about 3,900 files) |
| Preview asks for a login | Vercel Deployment Protection is on. Change it in project settings if reviewers need access |

Check Vercel's current plan limits and terms before a public launch: a first visit downloads tens of megabytes of models and tiles. Model credits in the pause menu and the map credit must stay visible.
