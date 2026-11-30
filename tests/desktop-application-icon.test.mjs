import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

function resources(bytes) {
  const pe = bytes.readUInt32LE(0x3c), optional = pe + 24;
  const count = bytes.readUInt16LE(pe + 6), size = bytes.readUInt16LE(pe + 20);
  const directory = optional + (bytes.readUInt16LE(optional) === 0x20b ? 112 : 96);
  const section = optional + size;
  const offset = rva => {
    for (let i = 0; i < count; i++) {
      const at = section + i * 40, start = bytes.readUInt32LE(at + 12);
      if (rva >= start && rva < start + Math.max(bytes.readUInt32LE(at + 8), bytes.readUInt32LE(at + 16))) return bytes.readUInt32LE(at + 20) + rva - start;
    }
    throw Error("Resource RVA is outside executable sections.");
  };
  const base = offset(bytes.readUInt32LE(directory + 16)), result = [];
  function walk(relative, ids) {
    const at = base + relative, entries = bytes.readUInt16LE(at + 12) + bytes.readUInt16LE(at + 14);
    for (let i = 0; i < entries; i++) {
      const entry = at + 16 + i * 8, name = bytes.readUInt32LE(entry), target = bytes.readUInt32LE(entry + 4);
      const next = [...ids, name];
      if (target & 0x80000000) walk(target & 0x7fffffff, next);
      else {
        const data = base + target, start = offset(bytes.readUInt32LE(data)), length = bytes.readUInt32LE(data + 4);
        result.push({ ids: next, bytes: bytes.subarray(start, start + length) });
      }
    }
  }
  walk(0, []); return result;
}

test("Windows Desktop icon packaging embeds exact multi-size images and preserves other resources", { skip: process.platform !== "win32", timeout: 60000 }, t => {
  const root = mkdtempSync(join(tmpdir(), "maskpilot-icon-test-")), executable = join(root, "MaskPilot.exe");
  t.after(() => { assert.equal(dirname(root), resolve(tmpdir())); rmSync(root, { recursive: true, force: true }); });
  copyFileSync(resolve("node_modules/electron/dist/electron.exe"), executable);
  const before = readFileSync(executable), beforeResources = resources(before);
  const invalid = join(root, "invalid.ico"); writeFileSync(invalid, Buffer.alloc(22));
  const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", resolve("scripts/desktop/set-windows-icon.ps1"), "-Executable", executable, "-Icon"];
  assert.throws(() => execFileSync("powershell.exe", [...args, invalid], { windowsHide: true, timeout: 30000, stdio: "pipe" }));
  assert.deepEqual(readFileSync(executable), before, "invalid input must not mutate the staged executable");
  const icon = resolve("apps/desktop/assets/maskpilot.ico"), source = readFileSync(icon);
  assert.match(execFileSync("powershell.exe", [...args, icon], { windowsHide: true, timeout: 30000, encoding: "utf8" }), /MASKPILOT_WINDOWS_ICON_READY/);
  const after = resources(readFileSync(executable)), groups = after.filter(x => x.ids[0] === 14);
  assert.ok(groups.length > 0);
  for (const group of groups) {
    const count = source.readUInt16LE(4); assert.equal(group.bytes.readUInt16LE(4), count);
    assert.equal(count, 9);
    for (let i = 0; i < count; i++) {
      const entry = 6 + i * 16, target = 6 + i * 14;
      assert.deepEqual(group.bytes.subarray(target, target + 12), source.subarray(entry, entry + 12));
      const id = group.bytes.readUInt16LE(target + 12), image = after.find(x => x.ids[0] === 3 && x.ids[1] === id && x.ids[2] === group.ids[2]);
      assert.ok(image);
      const size = source.readUInt32LE(entry + 8), start = source.readUInt32LE(entry + 12);
      assert.deepEqual(image.bytes, source.subarray(start, start + size));
    }
  }
  for (const row of beforeResources.filter(x => ![3, 14].includes(x.ids[0]))) {
    assert.deepEqual(after.find(x => JSON.stringify(x.ids) === JSON.stringify(row.ids))?.bytes, row.bytes);
  }
});

test("caption artwork specializes only small Windows frames while preserving the original large images", () => {
  function frames(path) {
    const bytes = readFileSync(path), result = new Map();
    assert.equal(bytes.readUInt16LE(0), 0); assert.equal(bytes.readUInt16LE(2), 1);
    const count = bytes.readUInt16LE(4); assert.equal(count, 9);
    for (let i = 0; i < count; i++) {
      const at = 6 + i * 16, width = bytes[at] || 256, size = bytes.readUInt32LE(at + 8), offset = bytes.readUInt32LE(at + 12);
      assert.ok(offset >= 6 + count * 16 && offset + size <= bytes.length);
      const png = bytes.subarray(offset, offset + size);
      assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      assert.equal(png.readUInt32BE(16), width); assert.equal(png.readUInt32BE(20), width);
      assert.equal(png[25], 6, "RGBA transparency must survive icon packaging");
      assert.ok(!result.has(width)); result.set(width, png);
    }
    return result;
  }
  const original = frames("apps/desktop/assets/maskpilot.ico"), caption = frames("apps/desktop/assets/maskpilot-caption.ico");
  for (const [size, png] of original) {
    if ([16, 20, 24].includes(size)) assert.notDeepEqual(caption.get(size), png);
    else assert.deepEqual(caption.get(size), png, "larger taskbar representations remain unchanged");
  }
  const main = readFileSync("apps/desktop/src/electron-main.js", "utf8");
  assert.ok(main.includes('process.platform === "win32" ? "maskpilot-caption.ico" : "maskpilot.png"'));
});
