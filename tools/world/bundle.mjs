// Moves the git-ignored browser world between machines as one checksummed archive.
//   node tools/world/bundle.mjs pack               writes data/raw/release/chennai-world.tar.gz and prints its SHA-256
//   node tools/world/bundle.mjs unpack FILE SHA256 verifies the archive, then replaces public/world/generated
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";

const [, , command, file, expected] = process.argv;
const parent = "public/world", folder = `${parent}/generated`, output = "data/raw/release/chennai-world.tar.gz";
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const required = ["manifest.json", "navigation.json.gz", "places.json.gz", "streets.json.gz", "street-auto.glb", "person-man.glb", "electric-gt-0.glb"];
function check(path) {
  const missing = required.filter(name => !existsSync(`${path}/${name}`));
  if (missing.length) throw new Error(`World data is incomplete in ${path}: ${missing.join(", ")}`);
}

if (command === "pack") {
  check(folder);
  mkdirSync("data/raw/release", { recursive: true });
  // Fixed order, owner and dates keep the checksum stable for identical content.
  execFileSync("tar", ["--sort=name", "--owner=0", "--group=0", "--numeric-owner", "--mtime=2026-01-01", "-I", "gzip -n -6", "-cf", output, "-C", parent, "generated"]);
  console.log(`${output}\nSHA-256 ${hash(output)}`);
} else if (command === "unpack" && file && expected) {
  const actual = hash(file);
  if (actual !== expected.toLowerCase()) throw new Error(`Checksum mismatch. Expected ${expected}, got ${actual}.`);
  const staging = `${parent}/.incoming`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  execFileSync("tar", ["-xzf", file, "-C", staging, "--no-same-owner"]);
  check(`${staging}/generated`);
  rmSync(folder, { recursive: true, force: true });
  renameSync(`${staging}/generated`, folder);
  rmSync(staging, { recursive: true, force: true });
  console.log("World data ready.");
} else {
  console.error("Usage: bundle.mjs pack | unpack FILE SHA256");
  process.exit(1);
}
