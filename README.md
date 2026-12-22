<h1 align="center">
  <img src="public/mark.svg" width="38" height="34" alt=""> Blobboard
</h1>

<p align="center">
  Explore Walrus Mainnet storage and see when your blobs, sites, and SuiNS names need renewal.
</p>
<p align="center">
  <a href="https://blobboard.wal.app/"><strong>Open dashboard</strong></a> ·
  <a href="https://blobboard.wal.app/#inspect/blobboard.sui">Try a site report</a> ·
  <a href="docs/data.md">How the data works</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<a href="https://blobboard.wal.app/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
    <img src="docs/images/dashboard-light.png" alt="Blobboard showing Walrus storage utilization, a 30-day history chart, and reservations by epoch" width="100%">
  </picture>
</a>

## Check a Walrus Site

Blobboard runs on Walrus Sites, so you can [inspect the dashboard itself](https://blobboard.wal.app/#inspect/blobboard.sui). No wallet connection or account is required.

1. Compare the **SuiNS name expiry** with the **estimated storage expiry**. Either can come first.
2. Expand a storage group to see which paths share a blob. Walrus can bundle several files into a single blob called a quilt.
3. Choose **Add to watchlist**, then open your [watchlist](https://blobboard.wal.app/#watchlist) and select **Export reminders**. Import the downloaded `.ics` file into your calendar.

To check your own site, paste a `.wal.app` URL or `.sui` name into the dashboard. A site object ID checks storage alone.

## Explore Mainnet

| View | What you can do |
| --- | --- |
| [Network](https://blobboard.wal.app/#network) | Compare storage usage and capacity over time, inspect future reservations, and download CSV readings. |
| [Operators](https://blobboard.wal.app/#network/operators) | Find a storage node and compare its shard allocation with the previous committee. |
| [Portfolio](https://blobboard.wal.app/#portfolio) | Scan a public Sui address for directly owned blobs and sites, then check renewals in batches. |
| [Updates](https://blobboard.wal.app/#updates) | Read Walrus announcements and Mainnet releases for the protocol and Walrus Sites. |

Open [Network → Sources](https://blobboard.wal.app/#network/sources) to check the timestamp and Sui checkpoint behind each reading. Watchlists and labels stay in your browser. Lookups send public identifiers to [data providers](docs/data.md#lookups-and-privacy).

## Run locally

Use Node.js 22.12 or later and npm. The dashboard works without API keys or a backend.

```sh
git clone https://github.com/reset-codes/blobboard.git
cd blobboard
npm ci
npm run dev
```

Open the local URL printed by Vite, normally [http://localhost:5173](http://localhost:5173).

## Audit a site from the terminal

After installing dependencies, run a read-only check against Mainnet.

```sh
npm run audit:site -- blobboard.wal.app
npm run --silent audit:site -- blobboard.sui --days 30 --json
```

The default warning window is 14 days. For scripts, combine `--silent` and `--json` to print only the JSON report.

| Exit code | Result | Meaning |
| --- | --- | --- |
| `0` | `covered` | All resource groups have matching certificates and the checked deadlines are outside the warning window. |
| `1` | `attention` | A checked deadline has passed or falls within the warning window. |
| `2` | `unverified` | The input could not be resolved or the available evidence was incomplete. |

The audit checks certificates held by the site's current owner. Check the site in a browser to confirm portal availability. [Read the coverage rules](docs/data.md#site-coverage).

## Development

[![Check dashboard](https://github.com/reset-codes/blobboard/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/reset-codes/blobboard/actions/workflows/check.yml)

Run `npm run check` for lint, tests, and a production build. The [contributor guide](CONTRIBUTING.md) covers the project structure, optional feed cache, and Walrus deployment settings.

[Report a bug](https://github.com/reset-codes/blobboard/issues/new/choose) · [Report a security issue privately](.github/SECURITY.md) · [MIT license](LICENSE) · [Third-party notices](public/third-party-notices.txt)
