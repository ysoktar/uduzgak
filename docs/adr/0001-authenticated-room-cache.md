# Authenticate Room register snapshots from ciphertext

A Room uses one fixed encryption key; intentionally rotating a key requires a new Room. Persist the original authenticated packets, not decrypted register values or a plaintext projection, and reconstruct the projection only after authenticating all cached and newly received packets. This trades replay cost for confidentiality and avoids treating a cached plaintext value as proof of the current key.

A manual preview still requires a successful remote download. A Room with no authenticated packets has no local proof of key ownership. Legacy plaintext records are excluded from the projection and retained until authenticated equivalent packets have been stored; missing, invalid or conflicting proof rejects the entire preview. This avoids silently discarding legacy data when an ephemeral relay can no longer replay it.

Browser cache refreshes use a per-Room exclusive lock across download, validation, storage and acknowledgement. If locking is unavailable, the browser refuses the refresh rather than risking concurrent mixed-key writes.
