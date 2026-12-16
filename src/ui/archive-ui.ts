import { chooseExport } from "./advanced-export";
import { isDisk, pipeInto } from "../storage/disk-file";
import { EXPORT_WORDS } from "./export-words";
import { saveFile } from "./file-actions";
import { LIBRARY_FILE, externalFolder } from "../storage/external-folder";
import type { FolderFiles } from "../storage/archive";
import type { Session } from "../app/session";
import { beginProgress } from "../app/progress";
import type { Progress } from "../app/progress";
import { be, plural, were } from "../doc/plural";
import type { ExportScope } from "../storage/archive";
import { readyForHidden, scopeWithHiddenChoice, scopeWithPrivacyChoice } from "./hidden-access";
import { ARCHIVE_EXTENSION, ArchiveError, sealedHooks, type ImportPlan } from "../storage/archive";
import { openBackupIndex, openBackupItems, openBackupKey } from "../storage/sealed-open";
import type { MetaChange } from "../assets/asset-catalog";
import { fileInFolders } from "../app/directory";
import { typeOfName } from "../storage/workspace-names";
import { MAX_IMPORT_BYTES } from "../assets/asset-library";
import { chooseDialog, confirmDialog, promptDialog } from "./confirm";
import { fmtBytes } from "./format";
import { busyProgress } from "./busy-screen";
import { desktopBridge } from "../storage/desktop-bridge";
import { safeName } from "../storage/files-zip";
import { checkLock } from "../assets/hidden-lock";

/** Export, download and import of `.canvast` archives (ADR 0008). Results are reported through the editor message. */

export const ARCHIVE_ACCEPT = `${ARCHIVE_EXTENSION},.zip,application/zip`;

export function isArchiveFile(f: File): boolean {
  return f.name.toLowerCase().endsWith(ARCHIVE_EXTENSION);
}

function tell(session: Session, message: string): void {
  session.editor.message = message;
  session.editor.changed();
}

/** A storage job's report as a progress notice: the stage in words with "n of m", and the bar for that stage. */
const stages = (p: Progress) => (stage: string, done: number, total: number): void => p.update(total > 0 ? done / total : null, `${stage}${total > 1 ? ` (${done} of ${total})` : ""}`);


export async function runExport(session: Session, asked: ExportScope): Promise<boolean> {
  const hiddenChosen = await scopeWithHiddenChoice(session, asked);
  const scope = hiddenChosen && (await scopeWithPrivacyChoice(session, hiddenChosen));
  return scope ? exportScope(session, scope) : false;
}

/** Advanced export: the Hidden items asked about first (their password once, at the start), then what goes in. */
export async function runAdvancedExport(session: Session): Promise<boolean> {
  const hidden = await scopeWithHiddenChoice(session, { kind: "workspace" });
  if (!hidden || !session.catalog) return false;
  const listing = await session.catalog.list();
  const items = listing.entries.filter((e) => !(e.hidden && hidden.skipHidden));
  const pick = await chooseExport(items, listing.folders, session.storage?.hidden ? null : MAX_IMPORT_BYTES);
  if (!pick) return false;
  if (pick.everything) {
    const scope = await scopeWithPrivacyChoice(session, hidden);
    return scope ? exportScope(session, scope) : false;
  }
  const { skipHidden, sealWith } = hidden;
  const carried = { ...(skipHidden !== undefined ? { skipHidden } : {}), ...(sealWith !== undefined ? { sealWith } : {}) };
  return exportScope(session, pick.canvases ? { kind: "workspace", only: pick.hashes, withStyles: pick.styles, ...carried } : { kind: "assets", hashes: pick.hashes, withStyles: pick.styles, ...carried });
}

async function exportScope(session: Session, scope: ExportScope): Promise<boolean> {
  const p = beginProgress(session.editor, "export", scope.kind === "workspace" && scope.since !== undefined ? EXPORT_WORDS.changes.progress : scope.kind === "workspace" && scope.noBytes ? "Saving the library index" : scope.kind === "workspace" && !scope.only ? EXPORT_WORDS.backup.progress : EXPORT_WORDS.canvast("items").progress);
  try {
    const r = await session.exportArchive(scope, stages(p));
    p.update(null, "handing the file over");
    if (!(await saveFile(r.fileName, r.blob))) return p.done("Nothing was exported."), false;
    const missing = r.manifest.missingAssets.length;
    const inc = r.manifest.incremental;
    const kept = r.manifest.assets.filter((a) => a.file).length;
    p.done(
      `Exported ${r.fileName} (${fmtBytes(r.blob.size)}; ${inc ? `only what changed since ${new Date(inc.since).toLocaleString()}: ` : ""}${plural(r.canvases, "canvas", "canvases")}, ${plural(r.objects, "object")}, ${plural(inc ? kept : r.manifest.assets.length, "file")}; checked before saving).` + (inc ? " Keep it with the full backup and the incremental ones before it: restoring takes them all together." : "") +
        (missing ? ` ${plural(missing, "file")} ${were(missing)} already missing and ${missing === 1 ? "is" : "are"} not included.` : "") +
        (r.unreadable ? ` ⚠ ${plural(r.unreadable, "object")} could not be read back from it: keep this workspace, and report it.` : ""),
    );
    return true;
  } catch (e) {
    p.fail(`Export failed: ${(e as Error).message}`);
    return false;
  }
}

/** Export the original files of a scope as a plain ZIP, after asking how to group them. */
export async function runExportFiles(session: Session, asked: ExportScope): Promise<boolean> {
  const scope = await scopeWithHiddenChoice(session, asked);
  if (!scope) return false;
  const layout = await chooseDialog({
    title: EXPORT_WORDS.zip(asked.kind === "assets" ? "items" : asked.kind === "workspace" ? "workspace" : asked.kind).title,
    lines: ["Every file keeps its original name. Choose how they are grouped inside the ZIP."],
    choices: [
      { value: "type", label: "By file type", help: "A folder for each extension: item.obj goes in obj, photo.png in png. Files with no extension go in other." },
      { value: "folder", label: "By my folders", help: "The folders you made in the Library; files with no folder go in the folder of their file type." },
    ],
    confirmLabel: EXPORT_WORDS.zip("items").label,
  });
  if (layout !== "type" && layout !== "folder") return false;
  const p = beginProgress(session.editor, "export", EXPORT_WORDS.zip("items").progress);
  try {
    const r = await session.exportFiles(scope, layout, stages(p));
    if (r.files === 0) {
      p.done("There are no files to export here.");
      return false;
    }
    p.update(null, "handing the file over");
    if (!(await saveFile(r.fileName, r.blob))) return p.done("Nothing was exported."), false;
    p.done(`Exported ${r.fileName} (${fmtBytes(r.blob.size)}; ${plural(r.files, "file")}).` + (r.missing ? ` ${plural(r.missing, "file")} ${were(r.missing)} missing and ${be(r.missing)} not included.` : ""));
    return true;
  } catch (e) {
    p.fail(`Export failed: ${(e as Error).message}`);
    return false;
  }
}

/**
 * Export a library folder: its files and those of its subfolders (the items listed in the mode the Library is in: shown ones, or hidden
 * ones in hidden mode, which are written readable after asking). As a folder on disk (desktop app, outside the workspace) or a ZIP,
 * keeping its folders or flat. A folder on disk is written file by file, each read back and checked against its SHA-256.
 */
export async function runExportFolder(session: Session, folder: { id: string; name: string }, hashes: string[], hidden: boolean): Promise<boolean> {
  if (!hashes.length) return tell(session, `There are no files in “${folder.name}” to export.`), false;
  if (hidden && !(await confirmDialog({ title: "Export hidden items", lines: [`${plural(hashes.length, "hidden item")} will be written readable (decrypted) where you export ${hashes.length === 1 ? "it" : "them"}, outside the app's protection.`], confirmLabel: "Export readable", danger: false }))) return false;
  const bridge = desktopBridge();
  const how = await chooseDialog({
    title: `Export “${folder.name}”`,
    lines: [`${plural(hashes.length, "file")}, with ${hashes.length === 1 ? "its" : "their"} names in the library.`],
    choices: [
      ...(bridge ? [{ value: "dir-folder", label: "Folder with subfolders", help: "A folder of the same name, where you choose (outside the workspace), with its subfolders inside it." }, { value: "dir-flat", label: "Folder, flattened", help: "Every file in one folder; two of the same name are numbered." }] : []),
      { value: "zip-folder", label: "ZIP with subfolders", help: "Its subfolders inside the ZIP." },
      { value: "zip-flat", label: "ZIP, flattened", help: "Every file at the top of the ZIP; two of the same name are numbered." },
    ],
    confirmLabel: "Export",
  });
  if (!how) return false;
  const layout = how.endsWith("flat") ? "flat" : "folder";
  const scope: ExportScope = { kind: "assets", hashes, under: folder.id, skipHidden: !hidden };
  const p = beginProgress(session.editor, "export", `Exporting “${folder.name}”`);
  try {
    if (how.startsWith("zip")) {
      const r = await session.exportFiles(scope, layout, stages(p));
      p.update(null, "handing the file over");
      if (!(await saveFile(`${safeName(folder.name, "Folder")}.zip`, r.blob))) return p.done("Nothing was exported."), false;
      p.done(`Exported ${safeName(folder.name, "Folder")}.zip (${fmtBytes(r.blob.size)}; ${plural(r.files, "file")}).` + (r.missing ? ` ${plural(r.missing, "file")} ${were(r.missing)} missing and ${be(r.missing)} not included.` : ""));
      return true;
    }
    const plan = await session.planFiles(scope, layout, stages(p));
    const out = await bridge!.exportTo.begin(safeName(folder.name, "Folder"));
    if (!out) return p.done("Nothing was exported."), false;
    let written = 0, missing = plan.missing;
    const failed: string[] = [];
    try {
      // (the folder's own name is the folder made there: its files go in it, not in a second one inside)
      const top = layout === "folder" ? `${safeName(folder.name, "Folder")}/` : "";
      for (const [i, f] of plan.files.entries()) {
        p.update(i / plan.files.length, `writing ${i + 1} of ${plan.files.length}`);
        const blob = await f.read();
        if (!blob) {
          missing++;
          continue;
        }
        const path = top && f.path.startsWith(top) ? f.path.slice(top.length) : f.path;
        if (isDisk(blob)) {
          // (too big to pass through the page: a part at a time, read back before it is there)
          const stream = bridge!.stream;
          const id = await stream.intoExport(out.id, path);
          const got = await pipeInto(stream, id, blob);
          if (got.hash === f.hash) (await stream.commit(id), written++);
          else (await stream.abort(id), failed.push(path));
        } else if ((await bridge!.exportTo.write(out.id, path, new Uint8Array(await blob.arrayBuffer()))) === f.hash) written++;
        else failed.push(path);
      }
    } finally {
      await bridge!.exportTo.end(out.id);
    }
    p.done(`Exported ${plural(written, "file")} to ${out.path}; each was read back and checked.` + (missing ? ` ${plural(missing, "file")} ${were(missing)} missing and ${be(missing)} not included.` : "") + (failed.length ? ` ${plural(failed.length, "file")} did not read back as written: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}.` : ""));
    return !failed.length;
  } catch (e) {
    p.fail(`Export failed: ${(e as Error).message}`);
    return false;
  }
}

/** Export the changes since the last backup of the workspace (an incremental backup), or tell why that cannot be. */
export async function runExportChanges(session: Session): Promise<void> {
  const last = await session.lastBackup();
  if (!last) return tell(session, "There is no backup to go on from yet: make a full backup first.");
  await runExport(session, { kind: "workspace", since: last.at });
}

/** Validate an archive (or a chain of backups: a full one and the incremental ones after it), show what it contains, and import it only after confirmation. */
export async function runImport(session: Session, picked: File | readonly File[], folder?: FolderFiles): Promise<void> {
  if (session.editor.blockEdit()) return;
  const files = Array.isArray(picked) ? (picked as readonly File[]) : [picked as File];
  if (!files.length) return;
  const file = files.length === 1 ? files[0]! : { name: `${files.length} backup files` };
  let plan;
  // An import keeps the app waiting behind one screen, stage by stage, so nothing is changed half-way.
  const reading = busyProgress(session.editor, `Reading ${file.name}`, ["Checking the file before anything is imported."]);
  try {
    plan = await session.readArchive(files.length === 1 ? files[0]! : files, folder, stages(reading));
    reading.done();
  } catch (e) {
    reading.fail(`Cannot import ${file.name}: ${e instanceof ArchiveError ? e.message : (e as Error).message}`);
    return;
  }
  // A library index and a backup are not the same file: say so, and send the person to the right place (ADR 0159).
  if (plan.libraryFile && !folder) {
    tell(session, `${file.name} is a library index, not a backup: it holds no files. Choose the library folder in Settings > Storage and open it there.`);
    return;
  }
  if (!plan.libraryFile && folder) {
    tell(session, `${file.name} is a backup (it holds the files), not a library index. Use ${EXPORT_WORDS.import.label} instead.`);
    return;
  }
  const canvases = plan.boards.reduce((n, b) => n + b.canvases.length, 0);
  const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;
  // A workspace backup can update this workspace (its boards and canvases by id) or come in beside it: an update first when the backup's
  // canvases are here (one made here, taken away and changed) or this workspace is still empty (it keeps their ids for the way back).
  if (plan.scope === "workspace" && !folder) {
    const here = (session.tree?.boards ?? []).flatMap((b) => b.canvases);
    const ids = new Set(here.map((c) => c.id));
    const ours = plan.boards.some((b) => b.canvases.some((c) => c.id && ids.has(c.id)));
    const empty = here.every((c) => c.objectCount === 0);
    const choices = [
      { value: "update", label: "Update this workspace", help: "As the backup is: its canvases replace theirs here, an item's details are the backup's. What changed here since your last backup is kept beside, as a conflict copy; what the backup does not have goes to a board of its own, or the library's deleted items." },
      { value: "add", label: "Add as boards", help: "Beside what is here: nothing here changes, the files and details it brings are added or merged." },
    ];
    const mode = await chooseDialog({ title: `How to import ${file.name}?`, lines: [ours ? "It holds canvases of this workspace." : empty ? "This workspace is empty." : "It is a backup of another workspace."], choices: plan.partial ? [choices[1]!] : ours || empty ? choices : [choices[1]!, choices[0]!], confirmLabel: "Next" });
    if (mode === null) return;
    plan.mode = mode === "update" ? "update" : "add";
  }
  const facts: Array<[string, string]> = [
    ["From", `“${plan.workspaceName}”${plan.files > 1 ? `, ${plan.files} files of a backup chain` : ""}`],
    ["Exported", plan.exportedAt ? new Date(plan.exportedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "at an unknown time"],
    ["Contains", [count(canvases, "canvas", "canvases"), count(plan.objects, "object"), count(plan.assets.length, "file")].join(" · ")],
    ["Checked", "All checksums and content hashes verified"],
    ["Goes to", plan.scope === "canvas" ? "A new canvas on the open board" : plan.scope === "assets" ? "The library: its files are added to the library" : plan.mode === "update" ? "This workspace, made as the backup is" : `${count(plan.boards.length, "new board")}; nothing existing is replaced`],
    ...(folder ? [["Originals", "Its files are the ones in the library folder"] as [string, string]] : []),
  ];
  const settings = session.settingsHook?.restorable(plan.settings) ?? 0;
  const carried = [
    ...(plan.libraryFile ? [{ name: "A library index", text: "Your canvases and the library's names, tags and folders, without the files." }] : []),
    ...(plan.workspaceLock ? [{ name: "The workspace password", text: "Used only if this device has none; the app then asks for it when it opens." }] : []),
    ...(plan.hiddenLock ? [{ name: "The Hidden items password", text: "Used only if this device has none." }] : []),
    ...(sealedHere(plan) ? [{ name: `${count(plan.sealed.length, "hidden item")}, encrypted by the desktop app`, text: "Their Hidden password is asked next; without it they are left out. Here they are kept as this browser keeps its own hidden items: not encrypted." }] : []),
    ...(settings ? [{ name: "Your settings", text: `${count(settings, "setting")} you have not changed on this device (theme, shortcuts, panel layout) ${settings === 1 ? "is" : "are"} restored; the others stay as they are here.` }] : []),
  ];
  const warnings = [
    ...(plan.incrementalOnly ? ["This is an incremental backup on its own: only the canvases that changed are in it. Add the full backup and the earlier incremental ones to restore everything."] : []),
    ...(plan.unresolved.length ? [`${count(plan.unresolved.length, "image")} ${plan.unresolved.length === 1 ? "refers" : "refer"} to files that are not in the archive; ${plan.unresolved.length === 1 ? "it shows" : "they show"} as missing unless already in your library.`] : []),
    ...(plan.problems.length ? [`Problems (${plan.problems.length}): ${plan.problems.slice(0, 5).join(" ")}${plan.problems.length > 5 ? ` …and ${plan.problems.length - 5} more.` : ""}`] : []),
  ];
  const ok = await confirmDialog({ title: folder ? "Open the library of this folder?" : `Import ${file.name}?`, lines: [], facts, list: { title: "Also in this file", items: carried }, warnings, confirmLabel: folder ? "Open library" : "Import", danger: false });
  if (!ok) return;
  const hidden = sealedHere(plan) ? await askBackupHidden(session, plan) : null;
  // The desktop app: hidden items a browser's backup brings readable are encrypted in this import, on its screen, when the Hidden items are
  // opened now (their password asked first); not a while after, when they are opened next (the details could be blanked meanwhile).
  // (with no Hidden password here yet, an empty workspace's, one is set now, typed twice: else they waited for the hidden list to be
  // opened, and were encrypted then, while it was browsed)
  const readable = [...plan.organization.values()].filter((o) => o.hidden).length;
  let backupHidden: string | null = null;
  if (readable && session.storage?.hidden && (await session.storage.hidden.state()) !== "open") {
    tell(session, `${plural(readable, "hidden item")} in this backup ${readable === 1 ? "is" : "are"} not encrypted: ${readable === 1 ? "it is" : "they are"} encrypted in this import, with the Hidden items' password.`);
    // (the backup's own Hidden password, where this workspace has none: asked once and checked against it, as the browser's import does;
    // it becomes this workspace's with the import, and opens the key that encrypts them)
    if (plan.hiddenLock && !(await session.hasPassword("hidden"))) backupHidden = await askBackupLock(plan.hiddenLock);
    if (backupHidden === null) await readyForHidden(session, true);
  }
  const saving = busyProgress(session.editor, folder ? "Opening the library" : `Importing ${file.name}`, ["Keep the app open until it ends."]);
  saving.update(null, "saving into the workspace");
  try {
    const r = await session.applyImport(plan, stages(saving));
    if (!r) {
      saving.done();
      return;
    }
    if (backupHidden !== null) await session.checkPassword("hidden", backupHidden); // (the backup's lock is this workspace's now: its key made and opened)
    const restored = session.settingsHook?.restore(plan.settings) ?? 0;
    // (an update: the workspace's settings are the backup's; this device's own stay as they are)
    if (plan.mode === "update") session.settingsHook?.adopt({ ...plan.settings, "@at": Date.now() });
    const opened = hidden ? await importBackupHidden(session, plan, hidden.key, saving) : null;
    const result =
      (restored ? `${plural(restored, "setting")} restored. ` : "") + `Imported ${plural(r.canvases, "canvas", "canvases")} and ${plural(r.objects, "object")}; ${plural(r.assetsAdded, "new file")} stored.` +
      (r.stylesAdded ? ` ${plural(r.stylesAdded, "saved style")} added.` : "") +
      (r.stillMissing ? ` ${plural(r.stillMissing, "file")} ${be(r.stillMissing)} still missing.` : "") +
      (r.conflicts ? ` ${plural(r.conflicts, "canvas", "canvases")} changed here since your last backup ${were(r.conflicts)} kept beside, as conflict copies.` : "") +
      (r.canvasesSetAside ? ` ${plural(r.canvasesSetAside, "canvas", "canvases")} not in the backup ${were(r.canvasesSetAside)} put on the board “Not in the backup”.` : "") +
      (r.itemsDeleted ? ` ${plural(r.itemsDeleted, "item")} not in the backup ${were(r.itemsDeleted)} deleted.` : "") +
      (opened ? ` ${plural(opened.n, "hidden item")} opened${opened.left ? `; ${plural(opened.left, "hidden item")} did not open or ${be(opened.left)} too big for the browser, and ${were(opened.left)} left out` : ""}.` : sealedHere(plan) ? ` ${plural(plan.sealed.length, "hidden item")} left out (encrypted by the desktop app).` : "");
    // The desktop build: the import's files are written into the workspace folder first (the busy screen shows how far), then the
    // app starts again on what it now holds, and says the result.
    if (session.storage?.folderWriting) {
      saving.update(null, "Writing the files into the workspace folder");
      await session.storage.flush(); // (its progress shows on this screen)
      // Every hidden item encrypted before the app starts again (the key is open now): a write that stopped half-way (one file it could not
      // write) is done again, while each pass gets further; not left for after the start, when it would begin again on its own.
      let left = 0;
      if (session.storage.hidden?.isOpen()) {
        left = await session.storage.folderWriting.sealPending();
        for (let tries = 0; left > 0 && tries < 8; tries++) {
          const now = await session.storage.folderWriting.sealPending();
          if (now >= left) break;
          left = now;
        }
      }
      sayAfterReload(left ? `${result} ${plural(left, "hidden item")} could not be encrypted yet: ${left === 1 ? "it is" : "they are"} tried again when the Hidden items are opened.` : result);
      stayUnlockedOnReload(); // (the person was in the workspace already: the start after the import does not ask for the password)
      location.reload(); // (the screen stays until the app starts again)
      return;
    }
    saving.done(result);
    if (hidden && opened?.n && !(await session.hasPassword("hidden"))) {
      const same = await confirmDialog({ title: "A password for the Hidden items here?", lines: ["This browser has no Hidden items password yet. Use the one you just typed?"], confirmLabel: "Use it", danger: false });
      if (same) await session.setPassword("hidden", hidden.password);
    }
  } catch (e) {
    saving.fail(`Import failed; nothing was changed: ${(e as Error).message}`);
  }
}

/** The Hidden password a backup carries (its kept form), asked until it is the one (null: Cancel). */
async function askBackupLock(lock: string): Promise<string | null> {
  for (let wrong = false; ; ) {
    const typed = await promptDialog({ title: "The Hidden items' password", lines: [wrong ? "That is not the backup's Hidden password. Try again, or Cancel to set one of this workspace's." : "This backup brings its Hidden items' password: enter it, and it becomes this workspace's too. Its hidden items are encrypted with it in this import."], value: "", confirmLabel: "Use it", secret: true });
    if (!typed) return null;
    if (await checkLock(lock, typed)) return typed;
    wrong = true;
  }
}

/** How many opened hidden items are hidden in one write. */
const HIDE_BATCH = 25;

/** Hidden items a desktop backup carries still encrypted, where the desktop app is not here to put them into its folder (the browser). */
const sealedHere = (plan: ImportPlan): boolean => plan.sealed.length > 0 && !sealedHooks.write && !!plan.hiddenKey;

/** Their Hidden password, asked until it opens their key (null: left out). Stretching it takes a few seconds in the browser. */
async function askBackupHidden(session: Session, plan: ImportPlan): Promise<{ key: CryptoKey; password: string } | null> {
  const n = plan.sealed.length;
  for (let wrong: string | null = null; ; ) {
    const typed = await promptDialog({
      title: "Hidden items in this backup",
      lines: [wrong ?? `${plural(n, "hidden item")} ${were(n)} encrypted by the desktop app. Enter their Hidden password to bring ${n === 1 ? "it" : "them"} in, or Cancel to leave ${n === 1 ? "it" : "them"} out.`],
      value: "",
      confirmLabel: "Open",
      secret: true,
    });
    if (!typed) return null;
    const p = busyProgress(session.editor, "Opening the hidden items", ["Their password is checked: a few seconds."]);
    // (a password that does not open the key, and a check that could not be made, are told apart: the second says why)
    const key = await openBackupKey(plan, typed).catch((e: unknown) => e as Error);
    p.done();
    if (key instanceof CryptoKey) return { key, password: typed };
    wrong = key instanceof Error ? `Their password could not be checked here: ${key.message || key.name}. Try again, or Cancel to leave them out.` : "That is not their password. Try again, or Cancel to leave them out.";
  }
}

/** The backup's hidden items opened and imported as hidden items, in hidden library folders of their own names. */
async function importBackupHidden(session: Session, plan: ImportPlan, key: CryptoKey, p: Progress): Promise<{ n: number; left: number }> {
  let n = 0, left = 0, at = 0;
  const filed: Array<{ hash: string; path: string[] }> = [];
  // (hidden a few at a time, in one write each: one write per file made a big import slow; the busy screen covers the library meanwhile)
  // (what the backup's index says of each: its date, tags, note, fields and favourite)
  const said = await openBackupIndex(plan, key);
  let unhidden: Array<{ hash: string; change: MetaChange }> = [];
  const hideNow = async (): Promise<void> => {
    if (unhidden.length) await session.catalog?.updateMetaEach(unhidden);
    unhidden = [];
  };
  for await (const it of openBackupItems(plan, key)) {
    p.update(at++ / plan.sealed.length, `opening the hidden items (${at} of ${plan.sealed.length})`);
    if (!it || it.bytes.length > MAX_IMPORT_BYTES || !session.assets) {
      left++;
      continue;
    }
    const { record } = await session.assets.importFileDetailed(new File([it.bytes], it.name, { type: typeOfName(it.name) }), false);
    const was = said.get(it.hash);
    unhidden.push({ hash: record.hash, change: { hidden: true, ...(was ? { importedAt: was.importedAt, ...(was.tags.length ? { addTags: was.tags } : {}), ...(was.note ? { note: was.note } : {}), ...(was.fields.length ? { fields: was.fields } : {}), ...(was.favorite ? { favorite: true } : {}) } : {}) } });
    filed.push({ hash: record.hash, path: it.folders });
    n++;
    if (unhidden.length >= HIDE_BATCH) await hideNow();
  }
  await hideNow();
  await fileInFolders(session, filed, true);
  return { n, left };
}

/** Write the library index into the library folder: the workspace without the bytes of the originals (ADR 0159). */
export async function runSaveLibraryFile(session: Session): Promise<boolean> {
  const p = beginProgress(session.editor, "library-index", "Saving the library index");
  try {
    const r = await session.exportArchive({ kind: "workspace", noBytes: true }, stages(p));
    p.update(null, "writing it to the folder");
    await externalFolder.writeLibraryFile(r.blob);
    p.done(`Saved the library index (${LIBRARY_FILE}) in the library folder (${fmtBytes(r.blob.size)}; ${plural(r.canvases, "canvas", "canvases")}, ${plural(r.objects, "object")}, ${plural(r.manifest.assets.length, "library item")}; checked before saving).`);
    return true;
  } catch (e) {
    p.fail(`Could not save the library index: ${(e as Error).message}`);
    return false;
  }
}

/** Open the library of the library folder: its library index is read, and every original in it is matched with a file of the folder. */
export async function runOpenLibraryFile(session: Session): Promise<void> {
  const file = await externalFolder.readLibraryFile();
  if (!file) {
    tell(session, `This folder has no ${LIBRARY_FILE}. On the device that has the library, click “Save library index”.`);
    return;
  }
  const p = beginProgress(session.editor, "library-index", "Opening the library");
  p.update(null, "looking at the files in the folder");
  const list = await externalFolder.list();
  p.done();
  await runImport(session, new File([file], file.name), list);
}

/** A message kept across a reload of the app (shown once, when it has started again). */
const AFTER_RELOAD_KEY = "canvast.afterReload";

export function sayAfterReload(text: string): void {
  try {
    sessionStorage.setItem(AFTER_RELOAD_KEY, text);
  } catch {
    // (no session storage: the reload just says nothing)
  }
}

const UNLOCKED_KEY = "canvast.stayUnlocked";

/** The next start of this window (the reload right after an import) opens without the password: it was given before the import. */
export function stayUnlockedOnReload(): void {
  try {
    sessionStorage.setItem(UNLOCKED_KEY, "1");
  } catch {
    // (no session storage: the start asks for the password as usual)
  }
}

/** Whether this start is that reload (asked once, then forgotten). */
export function takeStayUnlocked(): boolean {
  try {
    const yes = sessionStorage.getItem(UNLOCKED_KEY) === "1";
    sessionStorage.removeItem(UNLOCKED_KEY);
    return yes;
  } catch {
    return false;
  }
}

/** The message kept for after the reload, once (then forgotten), or null. */
export function takeAfterReload(): string | null {
  try {
    const text = sessionStorage.getItem(AFTER_RELOAD_KEY);
    sessionStorage.removeItem(AFTER_RELOAD_KEY);
    return text;
  } catch {
    return null;
  }
}
