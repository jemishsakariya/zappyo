# BE-0004 — Build processing is one staged, resumable BullMQ job

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/worker/src/game-processing`, `game_builds` table, the `game-builds` module, the admin upload screen |

## Context

Processing a game build has many steps: download from quarantine, check the archive, scan for malware,
extract safely, check files, detect the entry point and engine, store thousands of files, and finalise. A
large Unity build can take minutes. Storage, the database or ClamAV can fail in the middle, the worker can
be restarted by a deploy, and an admin may cancel.

The spec asks for automatic retry of recoverable failures, progress and error logs, failed upload recovery,
cancellation, and cleanup of temporary files.

## Decision

Build processing is **one BullMQ job** (`process-build`) on the `game-processing` queue that runs a fixed
list of **stages** in order:

`DOWNLOAD → ARCHIVE_CHECK → MALWARE_SCAN → EXTRACT → FILE_CHECK → DETECT → CONFIGURE → STORE → FINALIZE`

- After each stage, the job saves `processing_stage`, `progress_percent` and a log line on the build row.
- When the job is retried (by BullMQ after a failure, or by an admin), it **starts from the saved stage**
  instead of from the beginning, as long as the inputs of that stage still exist. *As built:* only BullMQ's
  own retries resume; an admin's retry clears the saved stage, so it starts again at `DOWNLOAD`.
- Every stage is idempotent. `STORE` skips files that are already stored with the right size.
- Failures are sorted into two kinds: **recoverable** (thrown, retried with backoff) and **permanent** (saved
  as `FAILED` or `REJECTED` with an error code, not retried).
- The job checks `is_cancel_requested` and worker shutdown between stages and between file batches.

Each stage is one file with one exported function, so it can be unit tested alone.

## Why

- A failure in the last stage does not repeat ten minutes of earlier work.
- One job per build is easy to reason about, to show in the admin panel and to cancel.
- The stage on the row tells an admin exactly where a build is or where it failed.
- Stages as plain functions are easy to read and test, and a new stage is a new file.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| One job with saved stages (chosen) | Simple to follow; resumable; one place for progress | Temp files must survive between attempts on the same worker, or the job re-downloads |
| One job, restart from the beginning on any failure | Simplest code | Wastes time and bandwidth on large builds; poor for flaky storage |
| A chain of separate jobs, one per stage (BullMQ flows) | Each stage retried independently; could spread over machines | More moving parts; temp files would need shared storage between jobs; harder to cancel and to read |
| A workflow engine | Built for this | A new system to run and learn; far too much for launch |

## Consequences

- If a retry lands on a worker without the temp folder (after a restart), the job goes back to `DOWNLOAD`.
  Stages before `STORE` are cheap enough to redo; `STORE` continues from what is already in the bucket.
- The quarantined upload must be kept until the build is `READY`, `REJECTED`, or failed past retention, so
  retry is possible.
- A failed or cancelled build's partly stored prefix is deleted.
- The job has a hard timeout and a maximum temp-disk budget. *As built:* the timeout ends the build with
  `PROCESSING_TIMEOUT`; the disk used by one job is bounded by the upload limits (the archive, then at most
  `maxExtractedBytes` of files once the archive is removed). There is no shared budget across jobs running
  at the same time; the worker's concurrency keeps that small.
- The stage list is part of the contract with the admin panel (it shows stage names). Changing it means
  updating the validation schema and the panel together.

## When to revisit

If builds become so large or so frequent that one worker cannot keep up, consider moving `STORE` to its own
job or giving the worker its own server. If stages need to run on different machines, consider BullMQ flows
with shared temp storage.
