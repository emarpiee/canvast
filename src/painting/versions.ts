/**
 * The names of Save Incremental Version and Save Incremental Backup, as the original's: a version is `name_001.ora` (the number one
 * higher, as many digits as before, a letter a to z added while that name is taken); a backup is `name~000.ora` (the first free number
 * of three digits; from a backup, its number one higher, with letters as a version's).
 */
const EXT = /\.\w{2,4}$/;

/** Steps the number one up (as many digits as it had), then letters a to z while the name is taken; null when they run out. */
function stepped(name: string, re: RegExp, mark: string, num: string, letter: string, taken: (n: string) => boolean): string | null {
  let base = String(Number(num) + 1);
  while (base.length < num.length) base = "0" + base;
  let l = letter;
  for (;;) {
    const out = name.replace(re, `${mark}${base}${l}${mark === "~" ? "." : "$3"}`);
    if (!taken(out)) return out;
    if (l === "z") return null;
    l = l ? String.fromCharCode(l.charCodeAt(0) + 1) : "a";
  }
}

/** The next incremental version's name (null: every letter taken). */
export function versionName(name: string, taken: (n: string) => boolean): string | null {
  const re = /_(\d{1,4})([a-z])?([.~])/, m = re.exec(name);
  if (m) return stepped(name, re, "_", m[1]!, m[2] ?? "", taken);
  const withV = EXT.test(name) ? name.replace(EXT, (e) => `_000${e}`) : `${name}_000.`;
  return stepped(withV, re, "_", "000", "", taken);
}

/** The next incremental backup's name (null: every letter taken). */
export function backupName(name: string, taken: (n: string) => boolean): string | null {
  const re = /~(\d{1,4})([a-z])?\./, m = re.exec(name);
  if (m) return stepped(name, re, "~", m[1]!, m[2] ?? "", taken);
  // (not a backup: the first free three-digit number, letters not used)
  for (let i = 0; ; i++) {
    const out = name.replace(EXT, (e) => `~${String(i).padStart(3, "0")}${e}`);
    if (out === name || !taken(out)) return out === name ? `${name}~${String(i).padStart(3, "0")}` : out;
  }
}
