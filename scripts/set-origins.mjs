#!/usr/bin/env node
/**
 * Updates Hotel A and Hotel B peer origins across AccessCheck before production
 * HTTPS deployment, then rebuilds all three Open Agentic Web networks.
 *
 * Usage:
 *   node scripts/set-origins.mjs --hotel-a https://hotel-a.example --hotel-b https://hotel-b.example [--dry-run]
 *
 * Optional env var:
 *   AGENTIC_WEB_DIR (defaults to D:\agentic-web)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const AGENTIC_WEB_DIR = process.env.AGENTIC_WEB_DIR || "D:\\agentic-web";
const BUILD_SCRIPT = path.join(AGENTIC_WEB_DIR, "skills", "agentify-website", "scripts", "build_network.mjs");

function parseArgs(argv) {
  const out = { hotelA: "", hotelB: "", dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--hotel-a") out.hotelA = argv[++i] || "";
    else if (arg === "--hotel-b") out.hotelB = argv[++i] || "";
    else if (arg === "--dry-run") out.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return out;
}

function normalizeOrigin(raw, label) {
  if (!raw) throw new Error(`Missing ${label}. Example: https://harborcrest.pages.dev`);
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`${label} must use https:// or http:// (got ${url.protocol})`);
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error(`${label} must be an origin without a path (got ${raw})`);
  }
  return url.origin;
}

function readCurrentOrigins() {
  const appJs = fs.readFileSync(path.join(ROOT, "sites", "accesscheck", "js", "app.js"), "utf8");
  const matchA = appJs.match(/venueId:\s*"hotel-a"[\s\S]*?origin:\s*"([^"]+)"/);
  const matchB = appJs.match(/venueId:\s*"hotel-b"[\s\S]*?origin:\s*"([^"]+)"/);
  if (!matchA || !matchB) {
    throw new Error("Could not detect current Hotel A / Hotel B origins in sites/accesscheck/js/app.js.");
  }
  return { oldA: matchA[1], oldB: matchB[1] };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const newA = normalizeOrigin(args.hotelA, "--hotel-a");
  const newB = normalizeOrigin(args.hotelB, "--hotel-b");
  if (newA === newB) {
    throw new Error("Hotel A and Hotel B must be deployed on separate origins.");
  }

  const { oldA, oldB } = readCurrentOrigins();
  const targetFiles = [
    "sites/accesscheck/agent-manifest.json",
    "sites/accesscheck/accesscheck.hocon",
    "sites/accesscheck/links.json",
    "sites/accesscheck/js/app.js",
  ];

  console.log(`Hotel A: ${oldA} -> ${newA}`);
  console.log(`Hotel B: ${oldB} -> ${newB}`);

  for (const rel of targetFiles) {
    const abs = path.join(ROOT, rel);
    const before = fs.readFileSync(abs, "utf8");
    const after = before.replaceAll(oldA, newA).replaceAll(oldB, newB);
    const changed = after !== before;
    console.log(`  ${args.dryRun ? "[dry-run] " : ""}${changed ? "update" : "unchanged"}: ${rel}`);
    if (!args.dryRun && changed) {
      fs.writeFileSync(abs, after, "utf8");
    }
  }

  if (args.dryRun) {
    console.log("Dry run complete. No files were written.");
    return;
  }

  const builds = [
    ["sites/hotel-a/harborcrest_inn.hocon", "sites/hotel-a/agent-manifest.json"],
    ["sites/hotel-b/cedarline_suites.hocon", "sites/hotel-b/agent-manifest.json"],
    ["sites/accesscheck/accesscheck.hocon", "sites/accesscheck/agent-manifest.json"],
  ];
  for (const [hocon, manifest] of builds) {
    console.log(`Building ${hocon}...`);
    execFileSync(process.execPath, [BUILD_SCRIPT, path.join(ROOT, hocon), "--manifest", path.join(ROOT, manifest)], {
      stdio: "inherit",
    });
  }
  console.log("Done. Next, run: node --test tests\\*.test.mjs");
}

main();
