# P06 fixes: selfie rush, upload size and bans

Built by Claude in the cloud, 2026-12-28, after the photo check test of the same day. It needs the
staff pages from PR 6, which is merged.

## What changed

1. **A rush of selfies.** The server prepared every selfie at once. It now prepares 4 at a time (`common/slots.ts`) and
   lets 400 wait in line. Anyone after that gets `503 DEPENDENCY_DOWN`: "Many people are sending a selfie right now. Try
   again in a minute." Their pose and upload stay valid. Sending twice takes one place in the line.
2. **File size.** An upload link to R2 can't limit the size, and the server loaded the whole file before checking it.
   `StorageService.get(key, maxBytes)` now refuses a bigger file before loading it. Selfies and profile photos both use it.
3. **Bans.** A ban, also one from a report, now closes a waiting check and deletes the selfie, so staff can't see or
   approve it. An unbanned person can start again. A restriction doesn't close the check.

## Numbers, before and after

Local server on 2 cores, 320 KB selfies, all sent at the same moment.

| People | Longest wait before | Longest wait after | App server memory before | After |
| --- | --- | --- | --- | --- |
| 400 | not measured | 14.7 s, nobody refused | not measured | 647 MB |
| 500 | 20.9 s, nobody refused | 14.6 s, 95 asked to try again | 894 MB | 736 MB |
| 1,000 | over 30 s for everyone | 16.9 s, 595 asked to try again | 1,379 MB | 1,128 MB |

The remaining memory in a rush comes from the local storage driver, where uploads pass through the API. With R2 they don't.

## Checks run

- 145 API tests passed (`pnpm test` split into three runs), `pnpm lint` and `pnpm typecheck` passed. 25 of those tests are new:
  22 in `photo-check-staff.e2e.spec.ts` and 3 in `storage.spec.ts`. After the line was made longer (100 to 400), the
  39 photo check and storage tests ran again.
- The size check ran against a small local server that answers like R2, not against R2 itself.

## Open questions

- The limits (4 and 400) are per API process and are set in code. They suit 2 cores; a bigger server can take more.
