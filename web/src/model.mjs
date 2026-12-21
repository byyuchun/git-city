export const LANGUAGE_COLORS = Object.freeze({
  Python: "#f7c873",
  JavaScript: "#f0d45d",
  TypeScript: "#6e9df4",
  Rust: "#ef8960",
  Go: "#59c7d5",
  CSS: "#c58bf2",
  HTML: "#e98372",
  Markdown: "#9eabb8",
  JSON: "#b9c876",
  Java: "#e59856",
  Ruby: "#ee737a",
  Shell: "#72ca9a",
  Other: "#8296a7",
});

export function validateDataset(dataset) {
  if (!dataset || dataset.format !== "git-city" || dataset.version !== 1) {
    throw new Error("This file is not a supported git-city export (expected format v1).");
  }
  if (!Array.isArray(dataset.commits) || dataset.commits.length === 0) {
    throw new Error("The export needs at least one commit.");
  }
  for (const [index, commit] of dataset.commits.entries()) {
    if (!commit || !Array.isArray(commit.changes)) {
      throw new Error(`Commit ${index + 1} is missing its file changes.`);
    }
  }
  return dataset;
}

export function replayAt(dataset, index) {
  const files = new Map();
  const end = Math.max(0, Math.min(index, dataset.commits.length - 1));
  for (let cursor = 0; cursor <= end; cursor += 1) {
    const commit = dataset.commits[cursor];
    if (commit.reset) files.clear();
    for (const change of commit.changes) {
      if (change.deleted) files.delete(change.path);
      else files.set(change.path, { ...change });
    }
  }
  return [...files.values()].filter((file) => !file.binary && file.lines > 0);
}

export function directoryOf(path) {
  const index = path.lastIndexOf("/");
  return index < 0 ? "root" : path.slice(0, index);
}

export function districtMap(dataset) {
  const directories = new Set();
  for (const commit of dataset.commits) {
    for (const change of commit.changes) {
      directories.add(directoryOf(change.path));
    }
  }
  const ordered = [...directories].sort((a, b) => a.localeCompare(b));
  const columns = Math.max(1, Math.ceil(Math.sqrt(ordered.length)));
  const rows = Math.max(1, Math.ceil(ordered.length / columns));
  return new Map(ordered.map((directory, index) => [
    directory,
    {
      x: (index % columns - (columns - 1) / 2) * 12,
      z: (Math.floor(index / columns) - (rows - 1) / 2) * 12,
      label: directory,
    },
  ]));
}

export function buildingHeight(lines) {
  if (!Number.isFinite(lines) || lines <= 0) return 0;
  return Math.min(16, Math.max(0.2, lines / 40));
}

export function layoutBuildings(files, districts) {
  const groups = new Map();
  for (const file of files) {
    const directory = directoryOf(file.path);
    if (!groups.has(directory)) groups.set(directory, []);
    groups.get(directory).push(file);
  }

  const buildings = [];
  for (const [directory, entries] of groups) {
    const center = districts.get(directory);
    if (!center) continue;
    entries.sort((a, b) => a.path.localeCompare(b.path));
    const columns = Math.max(1, Math.ceil(Math.sqrt(entries.length)));
    const rows = Math.ceil(entries.length / columns);
    for (const [index, file] of entries.entries()) {
      buildings.push({
        ...file,
        directory,
        x: center.x + (index % columns - (columns - 1) / 2) * 2.05,
        z: center.z + (Math.floor(index / columns) - (rows - 1) / 2) * 2.05,
        height: buildingHeight(file.lines),
        color: LANGUAGE_COLORS[file.language] || LANGUAGE_COLORS.Other,
      });
    }
  }
  return buildings;
}

export function cityStats(files) {
  return {
    files: files.length,
    lines: files.reduce((total, file) => total + file.lines, 0),
    districts: new Set(files.map((file) => directoryOf(file.path))).size,
    languages: new Set(files.map((file) => file.language)).size,
  };
}

export function commitLabel(commit) {
  const date = new Date(commit.timestamp);
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}
