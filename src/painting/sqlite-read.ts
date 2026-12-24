/**
 * A database file's tables read, without writing: what another program's files keep inside (a .clip keeps its layers so). The file's
 * own documented format: pages, table trees, records; rows of a table come with its columns by name, an `INTEGER PRIMARY KEY` column
 * as the row's id. Indexes, writing and WAL files are not read (a file inside another is never in WAL).
 */
export type Value = number | string | Uint8Array | null;
export type Row = Record<string, Value>;

export class Sqlite {
  private readonly v: DataView;
  readonly pageSize: number;
  private readonly usable: number;
  private schema: Array<{ type: string; name: string; root: number; sql: string }> | null = null;

  constructor(private readonly b: Uint8Array) {
    if (b.length < 100 || String.fromCharCode(...b.subarray(0, 15)) !== "SQLite format 3") throw new Error("not a database file");
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const ps = this.v.getUint16(16);
    this.pageSize = ps === 1 ? 65536 : ps;
    this.usable = this.pageSize - b[20]!;
  }

  /** The names of its tables. */
  tables(): string[] {
    return this.master().filter((t) => t.type === "table").map((t) => t.name);
  }
  /** Every row of a table, its columns by name; none when it has no such table. */
  rows(table: string): Row[] {
    const t = this.master().find((x) => x.type === "table" && x.name.toLowerCase() === table.toLowerCase());
    if (!t) return [];
    const cols = columnsOf(t.sql), key = cols.findIndex((c) => c.key);
    const out: Row[] = [];
    this.walk(t.root, (rowid, rec) => {
      const r: Row = {};
      cols.forEach((c, i) => (r[c.name] = i === key ? rowid : (rec[i] ?? null)));
      out.push(r);
    });
    return out;
  }

  private master(): Array<{ type: string; name: string; root: number; sql: string }> {
    if (!this.schema) {
      this.schema = [];
      this.walk(1, (_, r) => this.schema!.push({ type: String(r[0] ?? ""), name: String(r[1] ?? ""), root: Number(r[3] ?? 0), sql: String(r[4] ?? "") }));
    }
    return this.schema;
  }

  private varint(at: number): [number, number] {
    let v = 0;
    for (let i = 0; i < 8; i++) {
      const c = this.b[at + i]!;
      v = v * 128 + (c & 127);
      if (c < 128) return [v, at + i + 1];
    }
    return [v * 256 + this.b[at + 8]!, at + 9];
  }

  /** A table tree's rows in order: each row's id and its record's values. */
  private walk(page: number, row: (rowid: number, rec: Value[]) => void, depth = 0): void {
    if (page < 1 || depth > 40) return;
    const base = (page - 1) * this.pageSize, hdr = base + (page === 1 ? 100 : 0), kind = this.b[hdr]!;
    if (base >= this.b.length) return;
    const n = this.v.getUint16(hdr + 3), cells = hdr + (kind === 0x05 ? 12 : 8);
    for (let i = 0; i < n; i++) {
      const at = base + this.v.getUint16(cells + i * 2);
      if (kind === 0x05) this.walk(this.v.getUint32(at), row, depth + 1);
      else if (kind === 0x0d) {
        const [len, a1] = this.varint(at), [rowid, a2] = this.varint(a1);
        row(rowid, record(this.payload(a2, len)));
      }
    }
    if (kind === 0x05) this.walk(this.v.getUint32(hdr + 8), row, depth + 1);
  }

  /** A cell's whole payload: what is on its page, then its overflow pages. */
  private payload(at: number, len: number): Uint8Array {
    const U = this.usable, X = U - 35;
    if (len <= X) return this.b.subarray(at, at + len);
    const M = Math.floor(((U - 12) * 32) / 255) - 23, K = M + ((len - M) % (U - 4)), local = K <= X ? K : M;
    const out = new Uint8Array(len);
    out.set(this.b.subarray(at, at + local));
    let got = local, next = this.v.getUint32(at + local), guard = 0;
    while (got < len && next && guard++ < 1e6) {
      const p = (next - 1) * this.pageSize, take = Math.min(len - got, U - 4);
      out.set(this.b.subarray(p + 4, p + 4 + take), got);
      got += take;
      next = this.v.getUint32(p);
    }
    return out;
  }
}

/** A record's values, by its header's serial types. */
function record(p: Uint8Array): Value[] {
  const v = new DataView(p.buffer, p.byteOffset, p.byteLength);
  const vi = (at: number): [number, number] => {
    let x = 0;
    for (let i = 0; i < 9; i++) {
      const c = p[at + i]!;
      if (i === 8) return [x * 256 + c, at + 9];
      x = x * 128 + (c & 127);
      if (c < 128) return [x, at + i + 1];
    }
    return [x, at + 9];
  };
  const [hl, h0] = vi(0), types: number[] = [];
  for (let at = h0; at < hl; ) {
    const [t, n] = vi(at);
    types.push(t);
    at = n;
  }
  const out: Value[] = [];
  let at = hl;
  // (two's complement: read as unsigned, then moved down when its top bit is set)
  const int = (n: number): number => {
    let u = 0;
    for (let i = 0; i < n; i++) u = u * 256 + p[at + i]!;
    return p[at]! & 0x80 ? u - 2 ** (8 * n) : u;
  };
  for (const t of types) {
    if (t === 0) out.push(null);
    else if (t >= 1 && t <= 6) {
      const n = [0, 1, 2, 3, 4, 6, 8][t]!;
      out.push(int(n));
      at += n;
    } else if (t === 7) out.push(v.getFloat64(at)), (at += 8);
    else if (t === 8 || t === 9) out.push(t - 8);
    else if (t >= 12) {
      const n = Math.floor((t - (t % 2 ? 13 : 12)) / 2), d = p.subarray(at, at + n);
      out.push(t % 2 ? new TextDecoder().decode(d) : d);
      at += n;
    } else out.push(null);
  }
  return out;
}

/** A table's columns from its CREATE TABLE text, in order, and which one is its row id. */
function columnsOf(sql: string): Array<{ name: string; key: boolean }> {
  const open = sql.indexOf("("), close = sql.lastIndexOf(")");
  if (open < 0 || close < open) return [];
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const c of sql.slice(open + 1, close)) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && !depth) (parts.push(cur), (cur = ""));
    else cur += c;
  }
  parts.push(cur);
  return parts
    .map((s) => s.trim())
    .filter((s) => s && !/^(primary|unique|check|foreign|constraint)\b/i.test(s))
    .map((s) => {
      const m = /^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|(\S+))\s*(.*)$/s.exec(s)!;
      return { name: m[1] ?? m[2] ?? m[3] ?? m[4]!, key: /^integer\s+primary\s+key\b/i.test(m[5] ?? "") };
    });
}
