# How Blobboard reads Walrus

Blobboard is a read-only Mainnet dashboard. Start with [Network → Sources](https://blobboard.wal.app/#network/sources) to see when each section was observed. Follow its checkpoint link to compare readings from the same point in time.

## What the dashboard measures

| Reading | Source and interpretation |
| --- | --- |
| Storage used | Reserved bytes reported by the Walrus system object. Encoding and storage overhead mean this can exceed the size of the original files. |
| Utilization | Used bytes divided by total capacity at the same checkpoint. Display units are decimal, so 1 PB is 10¹⁵ bytes. |
| Reserved storage | Capacity already booked for each future epoch. New bookings and extensions can change these numbers. |
| Operators | Current committee members and their shard counts. Shard share measures allocation. It does not measure node uptime. |
| Epoch timing | The epoch start and duration give an estimated calendar date for a storage end epoch. Check the end epoch again before renewing. |
| Activity | Recent certification and extension events on Sui. One blob can produce multiple events. |

The [network reader](../src/utils/network.js) queries the Walrus system and staking objects through Sui GraphQL. [Mainnet object IDs](../src/utils/sui.js) can be checked against the [Walrus network reference](https://docs.wal.app/docs/network-reference).

## Live and saved readings

The dashboard starts with a [bundled snapshot](../src/snapshot.json) and any newer readings saved in the browser. It requests fresh network data on load and approximately every five minutes while the tab is visible.

Each section keeps its own checkpoint. If a refresh returns new capacity data but omits the committee, the dashboard updates capacity and keeps the previous committee reading marked **Saved**. A reading ten minutes old also loses its **Live** label. A missing value never counts as zero.

The [history chart](../src/utils/history.js) samples checkpoints and uses their recorded timestamps. Samples can be unevenly spaced. The first and last readings in an epoch may fall inside its actual boundaries. Download the chart CSV to inspect the underlying observations.

## Site coverage

An [inspection of Blobboard](https://blobboard.wal.app/#inspect/blobboard.sui) illustrates how several resource paths can depend on a single blob. The [site inspector](../src/utils/walrus.js) and [command-line report](../src/utils/audit.js) use the same rules.

1. Resolve the supplied name to a site object. When you supply an object ID directly, the report skips the name check.
2. Group site paths by Walrus blob ID. Paths in the same quilt share a storage term.
3. For each group, find the latest end epoch among certified copies held directly by the site owner.
4. Use the earliest of those group end epochs as the site's storage deadline. Compare it with the SuiNS expiry separately.

For example, if one group has copies ending at epochs 72 and 78 and a second group ends at 75, the site estimate is **epoch 75**. The second group needs attention first.

A check reads up to 500 site fields and 500 owner blob objects. An incomplete scan or a missing match leaves coverage unverified. Another address could hold a valid copy. Owners can also delete eligible blobs early. A coverage result alone cannot establish availability through a portal.

## Lookups and privacy

- **Objects, names and addresses** go to the configured Sui GraphQL endpoint. Portfolio totals cover loaded, directly owned registrations. Shared or wrapped objects may be absent.
- **Walrus content IDs** trigger a [header check](../src/utils/walrus.js) on the Mainnet aggregator. The HTTP `HEAD` request reads response headers without downloading the file. The result describes that endpoint at the time of the request.
- **Watchlists** use browser storage for the current site. Labels stay local. Refreshing saved entries sends their public identifiers for verification. If you switch browsers or domains, use **Watchlist → Move your watchlist** to export and restore a JSON backup. Keep backups and calendar files private.
- **Updates** come from the [Walrus blog](https://walrus.xyz/blog), [protocol releases](https://github.com/MystenLabs/walrus/releases) and [Sites releases](https://github.com/MystenLabs/walrus-sites/releases). A failed feed keeps its previous entries.

The optional [feed cache](../CONTRIBUTING.md#optional-feed-cache) handles aggregate data only. Individual inspections go directly to the public data providers.
