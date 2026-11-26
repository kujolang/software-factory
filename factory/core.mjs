import './settings.mjs';
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
const activeChildren = new Set();
export function trackOwnedChild(child) {
  activeChildren.add(child);
  child.once("close", () => activeChildren.delete(child));
  return child;
}
// Native Dispatch starts detached workers. Losing their immediate parent must
// stop the worker itself, without signalling any retained or reused parent PID.
export function watchWorkerParent() {
  const parent = process.ppid;
  if (parent <= 1) throw Error("Native worker has no live parent");
  const timer = setInterval(() => {
    if (parent <= 1 || process.ppid !== parent) process.kill(process.pid, "SIGTERM");
  }, 250);
  timer.unref();
  process.once("exit", () => clearInterval(timer));
}
function killActiveChildren() {
  for (const child of activeChildren) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  }
}
let shutdownSignal = "";
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    if (shutdownSignal) return;
    shutdownSignal = signal;
    const code = signal === "SIGTERM" ? 143 : 130;
    const pending = new Set(activeChildren);
    // Reap owned children before exiting; immediate exit can orphan zombies.
    // A stuck pipe or platform failure must not keep the controller alive forever.
    const deadline = setTimeout(() => process.exit(code), 2000);
    for (const child of pending) child.once("close", () => {
      pending.delete(child);
      if (!pending.size) { clearTimeout(deadline); process.exit(code); }
    });
    killActiveChildren();
    if (!pending.size) { clearTimeout(deadline); process.exit(code); }
  });
process.once("exit", killActiveChildren);
export const root = path.resolve(import.meta.dirname, "..");
export const json = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
function atomicWrite(file, bytes, mode) {
  const temporary = path.join(path.dirname(file), ".factory-" + crypto.randomUUID() + ".tmp");
  const fd = fs.openSync(temporary, "wx", mode);
  try {
    try {
      fs.writeFileSync(fd, bytes);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
export const save = (p, v) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  atomicWrite(p, JSON.stringify(v, null, 2) + "\n", 0o600);
};

const maxJournalBytes = 8_000_000;
const maxJournalEvents = 10_000;
const maxEventBytes = 1_000_000;
function journalSize(fd) {
  const stat = fs.fstatSync(fd);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxJournalBytes)
    throw Error("Event journal must be a bounded, unlinked regular file");
  return stat.size;
}
function lastEvent(fd, size) {
  if (size === 0) return null;
  const end = Buffer.alloc(1);
  if (fs.readSync(fd, end, 0, 1, size - 1) !== 1 || end[0] !== 10)
    throw Error("Event journal ends with an incomplete record");
  const blocks = [];
  let bytes = 0;
  let position = size - 1;
  while (position > 0 && bytes <= maxEventBytes) {
    const block = Buffer.alloc(Math.min(4096, position));
    position -= block.length;
    if (fs.readSync(fd, block, 0, block.length, position) !== block.length)
      throw Error("Event journal changed while reading");
    const separator = block.lastIndexOf(10);
    const part = block.subarray(separator + 1);
    bytes += part.length;
    if (bytes > maxEventBytes) break;
    blocks.push(part);
    if (separator !== -1 || position === 0)
      return JSON.parse(Buffer.concat(blocks.reverse(), bytes).toString("utf8"));
  }
  throw Error("Invalid or oversized event journal record");
}
export function event(dir, type, fields = {}) {
  const lock = path.join(dir, ".event-lock");
  const deadline = Date.now() + 10000;
  while (true) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (e) {
      if (e.code !== "EEXIST" || Date.now() > deadline)
        throw Error("Event journal lock unavailable");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try {
    const fd = fs.openSync(path.join(dir, "events.jsonl"),
      fs.constants.O_RDWR | fs.constants.O_APPEND | fs.constants.O_CREAT |
      fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600);
    try {
      const size = journalSize(fd);
      const prior = lastEvent(fd, size);
      if (size !== 0 && (!prior || prior.schema !== "kujo.factory.event/v1" ||
        !Number.isSafeInteger(prior.seq) || prior.seq < 1 || typeof prior.type !== "string"))
        throw Error("Invalid event journal tail");
      const identity = {
        schema: "kujo.factory.event/v1",
        id: crypto.randomUUID(),
        runId: path.basename(dir),
        seq: (prior?.seq ?? 0) + 1,
        timestamp: new Date().toISOString(),
        type,
      };
      if (Object.keys(fields).some(key => Object.hasOwn(identity, key)))
        throw Error("Event fields cannot override journal identity");
      const e = { ...identity, ...fields };
      const line = JSON.stringify(e) + "\n";
      const bytes = Buffer.byteLength(line);
      if (e.seq > maxJournalEvents || bytes > maxEventBytes || size + bytes > maxJournalBytes)
        throw Error("Event journal budget exceeded");
      fs.writeFileSync(fd, line);
      return e;
    } finally {
      fs.closeSync(fd);
    }
  } finally {
    fs.rmdirSync(lock);
  }
}
export function events(dir) {
  let fd;
  try {
    fd = fs.openSync(path.join(dir, "events.jsonl"),
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  try {
    const size = journalSize(fd);
    const buffer = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      const read = fs.readSync(fd, buffer, offset, size - offset, offset);
      if (read === 0) throw Error("Event journal changed while reading");
      offset += read;
    }
    const lines = buffer.toString("utf8").trim().split("\n").filter(Boolean);
    if (lines.length > maxJournalEvents) throw Error("Event journal count exceeds bound");
    return lines.map(JSON.parse);
  } finally {
    fs.closeSync(fd);
  }
}
const maxCandidateFileBytes = 32 * 1024 * 1024;
const maxCandidateBytes = 512 * 1024 * 1024;
export function files(dir) {
  const root = path.resolve(dir);
  if (!fs.lstatSync(root).isDirectory()) throw Error("Candidate root must be a plain directory");
  const names = [];
  let entries = 0;
  const walk = (prefix, depth) => {
    if (depth > 32) throw Error("Candidate directory depth exceeded");
    const listing = fs.opendirSync(path.join(root, prefix));
    try {
      let entry;
      while ((entry = listing.readSync()) !== null) {
        if (++entries > 25_000) throw Error("Candidate entry limit exceeded");
        const name = prefix + entry.name;
        if (entry.isDirectory()) walk(name + "/", depth + 1);
        else if (entry.isFile()) names.push(name);
        else throw Error("Candidate entry must be a plain file or directory");
      }
    } finally {
      listing.closeSync();
    }
  };
  walk("", 0);
  return names.sort();
}
function withCandidateFile(file, maxBytes, read) {
  const fd = fs.openSync(file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n || before.size > BigInt(maxBytes))
      throw Error("Candidate file or byte budget rejected");
    const result = read(fd, Number(before.size));
    const after = fs.fstatSync(fd, { bigint: true });
    if (before.size !== after.size || before.nlink !== after.nlink ||
      before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs)
      throw Error("Candidate file changed while reading");
    return result;
  } finally {
    fs.closeSync(fd);
  }
}
function readExactly(fd, buffer, offset, length) {
  let read = 0;
  while (read < length) {
    const count = fs.readSync(fd, buffer, offset + read, length - read, null);
    if (count === 0) throw Error("Candidate file ended while reading");
    read += count;
  }
}
export function digest(dir) {
  const hash = crypto.createHash("sha256");
  // Base64 groups span three source bytes. Keep this chunk size divisible by three.
  const chunk = Buffer.alloc(48 * 1024);
  let total = 0;
  let separator = "";
  for (const name of files(dir)) {
    hash.update(separator + name + "\0");
    withCandidateFile(path.join(dir, name), Math.min(maxCandidateFileBytes, maxCandidateBytes - total), (fd, size) => {
      total += size;
      let remaining = size;
      while (remaining > 0) {
        const count = Math.min(remaining, chunk.length);
        readExactly(fd, chunk, 0, count);
        hash.update(chunk.subarray(0, count).toString("base64"));
        remaining -= count;
      }
    });
    separator = "\n";
  }
  return hash.digest("hex");
}
export function materialize(dir, bundle, allowed) {
  if (!bundle || !Array.isArray(bundle.files) || bundle.files.length > 20)
    throw Error("Invalid bundle");
  const root = path.resolve(dir);
  if (!fs.lstatSync(root).isDirectory()) throw Error("Proposal root must be a plain directory");
  const proposed = new Set();
  const targets = [];
  for (const f of bundle.files) {
    if (
      !f || typeof f.path !== "string" ||
      typeof f.content !== "string" ||
      f.content.length > 180000 ||
      !allowed(f.path) ||
      path.isAbsolute(f.path) ||
      /[\\:\x00-\x1f\x7f]/.test(f.path)
    )
      throw Error("Rejected artifact path or size");
    const parts = f.path.split("/");
    if (parts.some(part => !part || /[. ]$/.test(part)))
      throw Error("Rejected artifact path or size");
    const identity = f.path.normalize("NFC").toLowerCase();
    if (proposed.has(identity) || [...proposed].some(existing =>
      existing.startsWith(identity + "/") || identity.startsWith(existing + "/")))
      throw Error("Conflicting proposal paths");
    proposed.add(identity);

    let parent = root;
    for (const part of parts.slice(0, -1)) {
      parent = path.join(parent, part);
      const stat = fs.lstatSync(parent, { throwIfNoEntry: false });
      if (stat && !stat.isDirectory()) throw Error("Unsafe proposal parent");
    }
    const target = path.join(parent, parts.at(-1));
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.nlink !== 1))
      throw Error("Unsafe proposal artifact");
    targets.push({ parent, target, content: f.content, mode: stat ? stat.mode & 0o777 : 0o666 });
  }
  for (const { parent, target, content, mode } of targets) {
    fs.mkdirSync(parent, { recursive: true });
    atomicWrite(target, content, mode);
  }
}
export async function command(
  bin,
  args,
  {
    cwd = root,
    timeout = 900000,
    input = "",
    maxBytes = 2_000_000,
    env = {},
  } = {},
) {
  if (shutdownSignal) throw Error("Controller shutdown in progress");
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw Error("Invalid command output limit");
  const start = Date.now();
  const child = spawn(bin, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
    detached: true,
  });
  activeChildren.add(child);
  const stdout = {chunks: [], bytes: 0};
  const stderr = {chunks: [], bytes: 0};
  let reason = "";
  const stop = (why) => {
    if (reason) return;
    reason = why;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  };
  const capture = (target, chunk) => {
    const remaining = maxBytes - target.bytes;
    if (remaining > 0) {
      const retained = chunk.length <= remaining ? chunk : Buffer.from(chunk.subarray(0, remaining));
      target.chunks.push(retained);
      target.bytes += retained.length;
    }
    if (chunk.length > remaining) stop("output_limit");
  };
  const timer = setTimeout(() => stop("timeout"), timeout);
  child.stdout.on("data", (chunk) => capture(stdout, chunk));
  child.stderr.on("data", (chunk) => capture(stderr, chunk));
  child.stdin.on("error", () => {});
  child.stdin.end(input);
  let code;
  try {
    code = await new Promise((resolve, reject) => {
      // Signal shutdown owns final exit; do not resume mission work while reaping.
      child.once("error", (error) => { if (!shutdownSignal) reject(error); });
      child.once("close", (code) => {
        if (shutdownSignal) activeChildren.delete(child);
        else resolve(code);
      });
    });
  } finally {
    clearTimeout(timer);
    activeChildren.delete(child);
  }
  return {
    code,
    out: Buffer.concat(stdout.chunks, stdout.bytes).toString("utf8"),
    err: Buffer.concat(stderr.chunks, stderr.bytes).toString("utf8"),
    reason,
    durationMs: Date.now() - start,
  };
}
export function snapshot(dir) {
  const maxBytes = 1_000_000;
  let total = 0;
  const sections = [];
  for (const name of files(dir)) {
    if (name.endsWith(".sqlite")) continue;
    const header = "\n--- " + name + " ---\n";
    const remaining = maxBytes - total - Buffer.byteLength(header);
    if (remaining < 0) throw Error("Candidate snapshot exceeds provider input budget");
    const text = withCandidateFile(path.join(dir, name), remaining, (fd, size) => {
      const buffer = Buffer.alloc(size);
      readExactly(fd, buffer, 0, size);
      return buffer.toString("utf8");
    });
    total += Buffer.byteLength(header) + Buffer.byteLength(text);
    if (total > maxBytes) throw Error("Candidate snapshot exceeds provider input budget");
    sections.push(header, text);
  }
  return sections.join("");
}
