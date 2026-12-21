# ADR 0212 — Files in the workspace folder stay as they are

- Status: accepted (1.4.165)
- Related: ADR 0177 (the workspace folder), ADR 0180 (file and folder names)
- Code: `src/storage/library-mirror.ts` (`write`), `src/storage/workspace-names.ts`

## Context

The desktop app kept each file of `library/` where its item's name and folder said, and three settings could rename and move files by themselves: tidy names (*Keep file names* off), *Sort by kind*, and the notes' *Rename on save* (whose *Clean* style overrode *Keep file names* for every text file). On 2026-12-21 the owner added an empty `WIP.txt` to a folder of their pictures while the app ran; it was moved into a new lowercase copy of that folder. With *Keep file names* on, a file named `what?.png` (allowed on Linux) was renamed `what-.png`, and an empty `My Art- 2024-` folder was made beside `My Art: 2024?`.

## Decision

- **A file already in the workspace folder moves only for what is done to its item in the app**: renamed, filed in another library folder, its library folder renamed or moved, hidden, shown again, deleted. The write still compares each item with its file, but one that does not fit is left where it is unless its item changed here since the last write (less a folder deleted outside the app), the library folders changed here, or an earlier such move failed.
- **A file named exactly as its item, in its place, fits** whatever characters it holds. Names are made portable (`keptFile`) only for a file the app writes or a rename in the app.
- **A library folder's place on disk is its own spelling first.**
- **Tidy names, Sort by kind and Rename on save are removed** with their settings (owner, 2026-12-21). The code is in the history (last in commit 6d244028). They may come back as a command the person runs on what they pick, with a preview of each rename, never by themselves.

## Given up

- Renaming files to a convention by a setting, and moving files by kind, without a command.
- A note renamed by its heading on save.
