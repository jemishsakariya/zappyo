# BE-0009 — Read game ZIP archives with yauzl

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | Team (the P2-BE-10 plan step leaves the library to the team) |
| **Affects** | `apps/worker` (`game-processing/zip-safety`, and extraction from P2-BE-11), [../game-pipeline.md](../game-pipeline.md) section 6, [../../tech-stack.md](../../tech-stack.md) |

## Context

Every uploaded game build is a ZIP that may be hostile. [../game-pipeline.md](../game-pipeline.md) section 6
asks for two things a ZIP library must make possible:

- check the whole archive **before** a single file is extracted, from the central directory only (paths,
  declared sizes, compression ratio, Unix file types);
- then extract **entry by entry as a stream**, counting real bytes, so a lying archive is stopped at the limit.

No ZIP library was in [../../tech-stack.md](../../tech-stack.md).

## Decision

The worker reads game archives with **yauzl** (3.4, pinned in the pnpm catalog), opened with
`lazyEntries: true`, `autoClose: false` and `decodeStrings: false`. File names are read as raw bytes and
decoded and checked by our own code (`decodeEntryName`, `normaliseBuildPath`); yauzl's own name handling is
not used.

## Why

- yauzl reads the central directory first and gives entries one at a time without extracting anything. That
  is exactly the "check, then extract" order the pipeline needs.
- Entries are streamed, never loaded into memory whole, so a 2 GB build does not need 2 GB of memory.
- With `decodeStrings: false` it hands over the raw name bytes. Its own decoding would quietly turn
  backslashes into slashes and stop on a bad path with an error message we would have to parse; our code
  must see the name as written to give each rule its own error code.
- It refuses multi-disk and strongly encrypted archives on its own, reads ZIP64, and exposes the external
  attributes (Unix mode) we need for the symlink rule.
- It is small (one tiny dependency), widely used, and was last released in 2026.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| yauzl (chosen) | Directory first, streamed entries, raw names, small | Callback API (we wrap it in promises); only store and deflate |
| adm-zip | Simple API | Reads the whole archive into memory; its extract helpers trust the archive's paths |
| unzipper | Streaming and a directory mode | Its best-known streaming mode reads local headers in order and does not look at the central directory first |
| node-stream-zip | Directory first, streamed | Less used and less actively released than yauzl |
| The system `unzip` command | Nothing to install in Node | Another binary in the image; hard to apply our rules before it writes files |
| Our own reader | Full control | ZIP64 and the format's corner cases are easy to get wrong; it is security-critical code to maintain |

## Consequences

- Only the two methods nearly every tool writes, "store" and "deflate", can be read. Archives using another
  method (LZMA, bzip2, Deflate64) are refused at `ARCHIVE_CHECK` with `INVALID_ARCHIVE` and a clear message.
- Names must be UTF-8. Very old tools write names in a DOS code page; those archives are refused with
  `UNSAFE_PATH` and a message asking for a UTF-8 ZIP, rather than guessing at the characters.
- Extraction (P2-BE-11) opens the archive the same way and builds every target path with the same shared
  functions, so the check and the extraction never disagree.
- yauzl is kept up to date with the rest of the worker's dependencies; `pnpm audit` in CI watches it.

## When to revisit

If yauzl stops being maintained, if a game engine we must support exports ZIPs with another compression
method, or if Node.js gains a built-in ZIP reader.
