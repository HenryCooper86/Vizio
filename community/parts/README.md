# Community parts

Parts makers have described and shared, one JSON file each. The editor's parts
library lists them under **Community parts**; adding one puts a copy in the
maker's own parts, where it works like any part they made themselves.

These are not catalog parts. A catalog part's every figure is traced to its
maker's document by this project. A community part's figures were entered by
the person named in `by`, from the documents in `sources`, and the editor says
so wherever it shows one.

## A file

`<slug>.json`, where the slug is the part's name in lower case with hyphens:

```json
{
  "vizioCommunityPart": 1,
  "part": { "id": "custom-…", "name": "…", "category": "Sensors", "pins": [] },
  "by": "the name or handle to credit",
  "sources": ["https://…/datasheet.pdf"],
  "added": "2026-11-22"
}
```

`part` is exactly what the editor's **Export parts** button writes for one
part (one entry of that file's `parts` list). Keep its `id`: designs that use
the part find it by that id.

## How to share one

See "Contributing a part" in [CONTRIBUTING.md](../../CONTRIBUTING.md). In
short: make the part in the editor, export it, wrap it as above, and open a
pull request with the document each figure came from.

## What is checked

`npm test` reads every file here (`src/parts/community.test.ts`): the shape
above with no extra keys, a valid part by the same strict check a design's own
parts get, a unique id and name, a file name that matches the name, and at
least one `https` source. A reviewer then checks each pin and figure against
the sources before merging. A part with a wrong pin is worse than no part.
