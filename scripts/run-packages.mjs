#!/usr/bin/env node
// Runs an npm script in every package that defines it. Uses bun when a package
// has bun.lock, otherwise npm (cache-and-tps uses package-lock.json).
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { spawnSync } from "node:child_process"
import path from "node:path"

const script = process.argv[2]
if (!script) {
  console.error("usage: node scripts/run-packages.mjs <script>")
  process.exit(2)
}
const root = path.resolve(import.meta.dirname, "..")
const packagesDir = path.join(root, "packages")
const failures = []
for (const name of readdirSync(packagesDir).sort()) {
  const dir = path.join(packagesDir, name)
  const manifestPath = path.join(dir, "package.json")
  if (!existsSync(manifestPath)) continue
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
  if (!manifest.scripts?.[script]) {
    console.log(`[skip] ${name}: no ${script} script`)
    continue
  }
  const manager = existsSync(path.join(dir, "bun.lock")) ? "bun" : "npm"
  console.log(`\n[run] ${name}: ${manager} run ${script}`)
  const result = spawnSync(manager, ["run", script], { cwd: dir, stdio: "inherit", env: process.env })
  if (result.status !== 0) failures.push(name)
}
if (failures.length) {
  console.error(`\nFailed packages: ${failures.join(", ")}`)
  process.exit(1)
}
console.log("\nAll packages passed.")
