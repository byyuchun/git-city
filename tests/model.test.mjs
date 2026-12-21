import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildingHeight,
  cityStats,
  districtMap,
  layoutBuildings,
  replayAt,
  validateDataset,
} from "../web/src/model.mjs";

const dataset = {
  format: "git-city",
  version: 1,
  repository: { name: "test-city" },
  commits: [
    {
      reset: true,
      changes: [
        { path: "src/app.py", lines: 10, language: "Python" },
        { path: "README.md", lines: 4, language: "Markdown" },
      ],
    },
    {
      changes: [
        { path: "src/app.py", lines: 20, language: "Python" },
        { path: "README.md", deleted: true },
        { path: "web/index.ts", lines: 8, language: "TypeScript" },
      ],
    },
  ],
};

test("replays updates, additions, and deletions from a reset point", () => {
  assert.deepEqual(replayAt(dataset, 0).map((file) => file.path), ["src/app.py", "README.md"]);
  const latest = replayAt(dataset, 1);
  assert.deepEqual(latest.map((file) => file.path), ["src/app.py", "web/index.ts"]);
  assert.equal(latest[0].lines, 20);
});

test("keeps district positions stable as the timeline grows", () => {
  const districts = districtMap(dataset);
  const original = districts.get("src");
  const buildings = layoutBuildings(replayAt(dataset, 1), districts);
  assert.deepEqual(districts.get("src"), original);
  assert.equal(buildings.length, 2);
  assert.ok(buildings.every((building) => building.height > 0));
  assert.equal(cityStats(replayAt(dataset, 1)).districts, 2);
});

test("height grows with line count and stays within the visual cap", () => {
  assert.equal(buildingHeight(0), 0);
  assert.equal(buildingHeight(100) / buildingHeight(10), 10);
  assert.equal(buildingHeight(10_000_000), 16);
});

test("rejects incompatible and empty exports", () => {
  assert.throws(() => validateDataset({ format: "else", version: 1, commits: [] }), /supported git-city/);
  assert.throws(() => validateDataset({ format: "git-city", version: 1, commits: [] }), /at least one commit/);
});

test("every bundled demo matches the viewer's dataset contract", () => {
  const catalog = JSON.parse(readFileSync(new URL("../web/data/catalog.json", import.meta.url), "utf8"));
  assert.equal(catalog.default, "requests");
  assert.equal(catalog.demos.length, 4);
  for (const demo of catalog.demos) {
    const bundled = JSON.parse(readFileSync(new URL(`../web/data/${demo.file}`, import.meta.url), "utf8"));
    assert.doesNotThrow(() => validateDataset(bundled), demo.repository);
    assert.equal(bundled.repository.name, demo.repository);
    assert.ok(bundled.commits.length >= 1);
  }
});
