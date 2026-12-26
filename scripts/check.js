"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const scanRoots = ["server", "client", "admin", "tests", "scripts"];
const extensions = new Set([".js", ".cjs", ".mjs"]);
const files = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && extensions.has(path.extname(entry.name))) files.push(full);
  }
}

for (const relative of scanRoots) walk(path.join(root, relative));
files.sort();

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], {
    cwd: root,
    encoding: "utf8"
  });
  if (result.status !== 0) {
    failed += 1;
    console.error(`\nSYNTAX FAIL: ${path.relative(root, file)}`);
    console.error(result.stderr || result.stdout || `exit ${result.status}`);
  }
}

if (failed) {
  console.error(`\n${failed}/${files.length} file JavaScript lỗi cú pháp.`);
  process.exit(1);
}
console.log(`OK syntax: ${files.length} file JavaScript.`);
