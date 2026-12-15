// Links that open a filled-in issue on Vizio's GitHub (R185). A link carries
// only what the reader is looking at: a catalog part's name or a page's
// address. Never a design, its name, a note or one of the maker's own parts,
// and nothing is sent until they press Submit on GitHub.
// The field names are the ids in .github/ISSUE_TEMPLATE/*.yml, and
// links.test.ts holds the two together.

const NEW_ISSUE = "https://github.com/HenryCooper86/Vizio/issues/new";

const issue = (template: string, title: string, fields: Record<string, string>): string =>
  `${NEW_ISSUE}?${new URLSearchParams({ template, title, ...fields })}`;

/** "This part's pins or figures are wrong", for a catalog part. `page` is where it was seen, when that says more. */
export const wrongPartHref = (partName: string, page?: string): string =>
  issue("wrong-part.yml", `Wrong part data: ${partName}`, { part: partName, ...(page ? { page } : {}) });

/** An idea, a question or a bug. */
export const FEEDBACK_HREF = `${NEW_ISSUE}?${new URLSearchParams({ template: "feedback.yml" })}`;

/** "I built this guide", for a wiring guide: its address and the board and part names, nothing else. */
export const testedGuideHref = (guide: string, boardName: string, partName: string): string =>
  issue("tested-guide.yml", `Tested guide: ${partName} on ${boardName}`, { guide, board: boardName, part: partName });
