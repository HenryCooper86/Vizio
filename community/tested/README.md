# Tested guides

Records that a person built one of Vizio's wiring guides (`/wiring/<part>-on-<board>`) on real hardware and said how it went. The guide's page shows each record under "Built and tested on a real board". A guide with no record says it has not been tested; Vizio's own checks passing is a different, weaker kind of evidence, and the page keeps the two apart.

## A file

`<part>-on-<board>-<handle>-<date>.json`, one file per test:

```json
{
  "vizioTestedGuide": 1,
  "board": "arduino-uno-r3",
  "part": "sg90",
  "by": "the name or handle to credit",
  "date": "2026-12-01",
  "vizio": "1.0.6",
  "result": "worked",
  "evidence": ["https://…/photo-or-video-or-post"]
}
```

- `board` and `part` are the part ids in the guide's address (`/wiring/<part>-on-<board>.html`).
- `date` is the day you tested, `YYYY-MM-DD`. `vizio` is the Vizio version or commit the guide was at (the footer of the editor or the repository's `package.json`).
- `result` is `worked` (as the guide says) or `worked-with-changes`. The second needs `changes`: what you did differently, in a few sentences (at most 600 characters).
- `evidence` is one to six `https` links to a photo, a video or a post that shows the build. Links only; nothing is hosted here.
- `by` is the name or handle you want credited (at most 60 characters). Nothing else about you goes in the file: no email, no address, no account ids.

## Rules

- A reviewer opens the evidence and checks that it shows this part on this board, wired as the guide says (or as `changes` says), before merging. A record whose evidence does not show that is not merged.
- One person can add several records; each is its own file. A later record does not replace an earlier one.
- A record is a claim by the person named in `by`. Vizio does not certify it, and the page says who made it.
- `npm test` reads every file (`src/wiring/tested.test.ts`) and names what is wrong with one. The easiest way to start is the "Built it? Tell us how it went" link at the foot of the guide: it opens an issue with the guide's details filled in.
