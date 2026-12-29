# Public web catalog index

The public Pages client speculatively fetches the immutable snapshot on a plain home-page load.
No credentials, referrer or user-specific query values are sent. The upstream native status
must match the verified epoch, manifest and count. Both sides check the exact
SHA-256 of the ordered JSON pairs. A missing, slow or invalid response uses the
existing index RPC. Any new manifest discards the prefetched bytes until the next verified
snapshot. Keep the final upstream status check and all write paths unchanged.

The Worker has only a private read-service binding and serves one immutable
object. Never expose the test bridge. Set the Mindex account through the
account-specific Wrangler profile. Before refreshing, compare the complete
upstream index with the sorted D1 pairs and verify response fields. Update the HTML, loader and Worker pins together. Restore the previous client to roll back. No data replay is
needed because this route accepts no writes.
