# Contributing to Blobboard

Looking for a first contribution? Reproduce a stale reading, improve a chart for keyboard users, or add a test for a site with multiple storage terms.

## Report a problem

Search [existing issues](https://github.com/reset-codes/blobboard/issues) or [open a report](https://github.com/reset-codes/blobboard/issues/new/choose). For a number that looks wrong, include the unit, time in UTC, and checkpoint from [Network → Sources](https://blobboard.wal.app/#network/sources). Mention whether the section showed **Live** or **Saved**.

Use the public `blobboard.sui` example where possible. Remove identifying labels and private information from screenshots and logs. Follow the [code of conduct](.github/CODE_OF_CONDUCT.md) when discussing a report or reviewing a change. [Report security issues privately](.github/SECURITY.md).

## Make a change

Follow the [local setup](README.md#run-locally) and create a branch in your fork. The app uses React and Vite. Development and tests require no wallet.

| Working on | Start here |
| --- | --- |
| Screens and navigation | [App.jsx](src/App.jsx), [components](src/components/) |
| Refreshes and saved data | [useDashboard.js](src/hooks/useDashboard.js), [useWatchlist.js](src/hooks/useWatchlist.js) |
| Storage and history | [network.js](src/utils/network.js), [history.js](src/utils/history.js) |
| Inspections and renewals | [walrus.js](src/utils/walrus.js), [audit.js](src/utils/audit.js), [renewal.js](src/utils/renewal.js) |
| Public feed cache | [worker.js](api/worker.js), [local.mjs](api/local.mjs) |

Run the same checks as [GitHub Actions](.github/workflows/check.yml).

```sh
npm run check
```

This runs ESLint, the Node.js [test suite](tests/), and the production build. Use `npm test` for a quicker pass or `npm run preview` to serve the built site locally.

- For data changes, add a focused test with synthetic inputs. Include an incomplete response or an epoch boundary when relevant. Preserve the original checkpoint of a saved value.
- For interface changes, check a narrow screen, keyboard navigation, and both color themes. Try a refresh with the network offline.
- In your pull request, describe the user-visible change and how you checked it. Attach a screenshot for visual changes when helpful.

## Optional feed cache

By default the browser reads public sources directly. To test the cache, start the local server with `npm run api`. In another terminal, run the following from the project root.

```sh
VITE_BLOBBOARD_API=http://127.0.0.1:8787 npm run dev
```

The server accepts `GET` requests to `/v1/network`, `/v1/history`, `/v1/operators`, `/v1/activity`, and `/v1/updates`. It rejects query strings. Stop the server and refresh the dashboard to exercise the direct-source fallback.

Set `VITE_SUI_GRAPHQL` to point the browser at another compatible Sui Mainnet GraphQL endpoint. Vite includes `VITE_*` values in the browser bundle. Use public URLs without credentials.

## Snapshot and deployment

`npm run snapshot` refreshes the [bundled data](src/snapshot.json) from public sources. Use it when updating that fallback intentionally. Review the diff separately from unrelated code changes.

`npm run build` produces the static site in `dist/`. GitHub Actions uploads that directory as a build artifact. Publishing to Walrus is a separate operation that can spend funds.

The [Mainnet configuration](deploy/mainnet/ws-resources.json) targets the live Blobboard site. For a fork, follow the [Walrus Sites deployment guide](https://docs.wal.app/docs/sites/getting-started/publishing-your-first-site) with your own resources file, metadata, and site ID. Deploying the frontend on Testnet still displays Mainnet data.

The [Walrus CLI adapter](scripts/walrus-preserve.mjs) skips automatic blob deletion during site updates. Other sites can still depend on those blobs. Their existing storage terms continue until expiry.
