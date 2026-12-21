# git-city

**Turn any Git history into a living 3D city.** Files become buildings, directories become districts, and the timeline lets you watch a codebase grow commit by commit.

![git-city preview: a dark dashboard framing a colorful 3D repository city and commit timeline](assets/git-city-preview.svg)

**[Explore the live city →](https://byyuchun.github.io/git-city/)**

## Try it in under a minute

```bash
git clone https://github.com/byyuchun/git-city.git
cd git-city
python3 -m http.server 8000 --directory web
```

Open [http://localhost:8000](http://localhost:8000). A real history of [psf/requests](https://github.com/psf/requests) is ready to explore; use **switch** to browse other public demos, drag to orbit, scroll to zoom, or press play to replay its history. The viewer is static and needs no build step. It loads Three.js from jsDelivr.

## Build a city from your repository

Requires Python 3.10+ and Git.

```bash
python3 -m pip install .
git-city export /path/to/your/repository --output web/data/my-city.json
```

In the viewer, choose **Open export** and select `my-city.json`. The export follows the first-parent history and includes up to the latest 120 commits by default. Use `--max-commits 40` to make a smaller export. Contributor emails are used only to create stable IDs; email addresses are not written into the JSON.

## What you can see

- Building height scales with file line count; language sets the building color.
- Each file's parent directory forms a district.
- Scrub or play the commit timeline to see buildings appear, change, and disappear.
- Contributor lights orbit the files each person last touched in the selected history.
- Hover over a building to inspect its path, line count, and language.

The viewer runs locally from static files and accepts a generated export through the file picker. It includes compact snapshots of Requests, GitHub's gitignore templates, and Awesome, plus a small illustrative city. Each public snapshot contains the latest 16 first-parent commits from its source repository.

See [the export format](docs/export-format.md) for the version 1 data contract and privacy details.

## Development

```bash
python3 -m unittest discover -s tests
node --test tests/model.test.mjs
```

## License

MIT. The viewer loads [Three.js](https://threejs.org/) from jsDelivr at runtime; see the [Three.js license](https://github.com/mrdoob/three.js/blob/dev/LICENSE).
