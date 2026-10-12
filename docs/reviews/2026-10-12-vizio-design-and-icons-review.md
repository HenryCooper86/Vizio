# Vizio design and icon review

Date: 2026-10-12
Baseline: `29e2cbc` on `main`
Status: first studio refinement implemented; remaining interaction improvements listed below.

## Purpose

Vizio helps product teams turn a mobility idea into a concept an engineer can review. The first reference concept records motorcycle ride footage that the rider retrieves afterward. The interface should help a team move between the outcome, the proposed system, and the evidence needed for review.

The user selected Lucide for interface icons and chose refinement of the current studio layout. `lucide-react` is already installed and used across the studio. The first pass establishes consistent icon roles, sizes, and states alongside stronger workflow visibility.

## First refinement delivered

- Project identity has its own row at narrower widths. Brief and Review retain visible labels; Export and Studio tools stay directly accessible. Supporting tools move into a compact popover.
- Review opens the current engineering report directly and provides a route back to Brief.
- Save indicators distinguish pending, saved, failed, and conflicting states. Their text is announced through one status region, and progress motion respects reduced-motion preferences.
- No-findings states retain the advisory explanation and disabled-pack context, using `ListChecks` rather than a safety shield.
- Note and external-reference glyphs use Lucide. The redundant search glyph is removed. Primary interface controls use consistent 16/20 px icon roles; compact header and canvas controls provide 44 px interaction areas.
- Library tabs fit their sidebar. Shared studio color and control tokens are defined in `src/components/studio-chrome.css`.

Verified 320, 390, 854, 900, 1280, and 1440 px layouts. At 390 px, the project-name input increased from about 22 px to 271 px. Checked direct Review → Brief navigation, compact tools, keyboard focus, open drawers, and assistant layering. Independent review identified two inherited CSS conflicts affecting drawer/history visibility and tablet popover layering; both were corrected and rechecked.

Validation: 663 frontend tests, 15 server tests, and the production build pass. Existing jsdom canvas notices and build chunk/import warnings remain.

## Evidence and scope

Reviewed the local helmet recording reference at the default 854 × 988 viewport, a 1440 × 960 desktop viewport, and a 390 × 844 compact viewport. Inspected the top bar, asset library, canvas toolbar, inspector, prototype checks, concept brief, and engineering report components. The brief contained four requirements and three assumptions.

This is a focused design review. Findings combine visible behavior with source evidence; proposed improvements are design judgments. A complete accessibility audit, usability study, and exhaustive review of the 3D and presentation interfaces remain separate work.

## Baseline findings, ordered by impact

The following findings describe the baseline before the first refinement. Items addressing icons, save/check states, header visibility, compact controls, and library tabs are implemented. Diagram labels, brief section navigation, link selection, and broader token migration remain future interaction work.

| Priority | Finding and evidence | Proposed improvement |
| --- | --- | --- |
| 1 | The top bar renders the same green `CheckCircle2` for every save status. `useProjects` can report saving, success, failure, or conflict. Sources: `src/components/TopBar.tsx:50`, `src/storage/useProjects.ts:26`. | Render a neutral progress icon while saving, a check only after success, and an alert for failure or conflict. Keep the text visible and announce changes through a status region. |
| 1 | At 390 px, the project-name input measures approximately 22 px wide. Primary workflow actions compete with utilities for header space. Sources: visible compact viewport; `src/styles.css:168`, `src/components/revision.css:133`. | Reserve a readable project identity row. Give Brief and Review labeled access; move supporting actions into an accessible overflow menu on compact screens. |
| 1 | Brief, Assistant, and Revisions lose their visible labels below 1250 px. Brief and Assistant have accessible names but no tooltip. The user must infer their meaning from similar small icons. Sources: `src/components/revision.css:133`, `src/App.tsx:326`. | Preserve the Brief label at common tablet widths. Give every icon-only action a descriptive tooltip and accessible button name. Make Review discoverable alongside Brief instead of requiring knowledge of the export menu. |
| 1 | The helmet drawing has overlapping, vertical, and upside-down part labels in the desktop screenshot. Labels inherit the part transform. Sources: visible desktop viewport; `src/canvas/Scene.tsx` item drawing. | Explore upright labels with leader lines or a numbered legend for dense layouts. Validate both the editor and exported report drawing; preserve part positions and rotations. |
| 2 | The no-findings state uses `ShieldCheck`, and its branch omits the advisory explanation shown with findings. This can read as a stronger assurance than the checks provide, especially with disabled packs. Source: `src/components/ChecksPanel.tsx:109`. | Use a process icon such as `ListChecks`, retain “No findings in enabled checks,” and keep the advisory explanation and disabled-pack information visible in every state. |
| 2 | Note selection uses a text pencil (`✎`); the product reference uses a text external-link arrow (`↗`). The search field adds `⌕` inside `kbd` despite already displaying `Search`, without a matching search shortcut handler. Sources: `src/components/Inspector.tsx:111`, `src/components/Inspector.tsx:326`, `src/components/Library.tsx:119`. | Use `StickyNote` and `ExternalLink` for these interface roles. Remove the redundant search glyph. Display a keyboard hint only when its shortcut works. |
| 2 | The inspected workspace contains Lucide icons at 12, 13, 14, 15, 16, 17, 18, 19, and 24 px. Similar actions vary between 15, 16, 18, and 19 px. | Establish role-based sizes: 16 px for labeled controls and row actions, 20 px for canvas tools and icon-only controls, and 12 px for supporting chevrons. Exceptions should have a defined purpose. |
| 2 | At 390 px, Brief, Assistant, and Revisions measure 32 × 36 px, while adjacent icon buttons measure 36 × 36 px. Sources: visible compact viewport; `.icon-button` and `.revision-action`. | Use one shared button contract. Keep desktop tools compact; give compact touch controls a consistent 44 px interaction area through layout and spacing. |
| 2 | The mobile brief measures 7170 px of content within a 675 px dialog. Requirements and assumptions sit far below the first six fields. Source: visible mobile dialog. | Add visible navigation between Brief, Requirements, and Assumptions, with counts and allocation summaries. Preserve a clear route to the report. |
| 2 | Linking uses native multiple-select lists with a Cmd/Ctrl instruction. Mobile readers receive a desktop interaction hint, and selected links are mixed into the full list. Source: `src/components/ConceptReviewDialog.tsx:18`. | Design a link picker with explicit checkbox selection, selected-link summaries, and search for larger projects. Include item, connection, and requirement context. |
| 3 | The asset-library tab row clips Models and causes horizontal overflow within the sidebar in the inspected desktop viewport. Source: visible library; `src/styles.css:252`. | Let the three tabs share the available width, compact the counts, or make scrolling intentional and visibly indicated. |
| 3 | Five shared color/radius variables exist at the stylesheet root, while review controls repeat similar hardcoded colors, radii, type sizes, and spacing. Sources: `src/styles.css:1`, `src/components/concept-review.css`. | Extend semantic tokens and shared button/field styles incrementally, starting with the controls touched in the first pass. |

## Proposed Lucide contract

Use named imports from `lucide-react` so the build includes the icons actually used. Lucide's React components render inline SVG and support size, color, and stroke customization. [Lucide React guide](https://lucide.dev/guide/react)

| Role | Icon | Visual rule |
| --- | --- | --- |
| Concept brief | `FileText` | Labeled workflow action, 16 px |
| Engineering review | `ClipboardList` | Labeled workflow action, 16 px |
| Requirements / advisory checks | `ListChecks` | Process and coverage, not certification |
| Assumptions / missing information | `CircleHelp` | Pair with an explicit evidence-status label |
| Parts / library | `Box` | Existing library metaphor |
| Properties | `SlidersHorizontal` | Existing properties metaphor |
| Canvas selection / pan / wiring | `MousePointer2`, `Hand`, `Cable` | 20 px tools; retain selected and disabled states |
| Note | `StickyNote` | Same metaphor in the toolbar, inspector, and item list |
| Search | `Search` | One search icon per search field |
| External reference | `ExternalLink` | 16 px beside the link's descriptive text |
| Download / undo / redo / history | `Download`, `Undo2`, `Redo2`, `History` | Existing action semantics |
| Saving / saved / save issue | `LoaderCircle`, `CircleCheck`, `CircleAlert` | State-specific icon and text; progress motion respects reduced-motion preferences |

Use `currentColor` and a default stroke width of 2. Specify the icon size at the component role, avoiding CSS rules that silently override per-icon sizing. Lucide supports global styling and a provider for shared defaults. [Global styling](https://lucide.dev/guide/react/advanced/global-styling), [stroke width](https://lucide.dev/guide/react/basics/stroke-width)

Decorative icons remain hidden from assistive technology. Put the accessible name on an icon-only button; visible text should describe important workflow actions and states. [Lucide accessibility](https://lucide.dev/guide/react/advanced/accessibility)

The Vizio brand mark and hardware illustrations continue to serve their existing identity and engineering-display roles. Diagram lines and badges need their own legibility rules; adopting Lucide for interface controls does not automatically resolve diagram-label placement.

## Component and token direction

| Contract | Proposed rule |
| --- | --- |
| Buttons | Primary, secondary, and icon-only variants share height, spacing, focus, hover, disabled, and busy states. |
| Icons | Sizes derive from control roles; color follows the surrounding action or state. |
| Typography | Readable project identity and workflow labels; 12–13 px utility text and 13–14 px form content; smaller text reserved for short supporting metadata. |
| Colors | Semantic text, muted text, surface, border, accent, warning, and error tokens. Status needs text as well as color. |
| Spacing | A small reusable scale around 4, 8, 12, 16, and 24 px, with exceptions for geometry and viewport layout. |
| Review states | Distinguish allocation, user-declared evidence status, and advisory findings. Linking an item is not evidence that a requirement has passed. |

## First-pass scope

Refine the current studio layout through icon consistency and truthful save/check states, then restructure compact header space so project identity and the brief/review workflow stay readable. Use shared control rules and Lucide icons in the existing components.

For this pass, validate every save state, every no-findings/disabled-pack state, accessible names for icon-only buttons, and the header at desktop, tablet, and compact widths. Existing editing, Undo, model bundles, and report exports should keep working.

The next interaction pass should address upright diagram labels, brief section navigation, and explicit link selection. These deserve their own review because they affect canvas rendering and how people navigate and edit engineering information.

## Remaining design work

Continue refining the current studio. The next useful pass is upright, readable diagram labels, followed by brief section navigation and explicit link selection. Keep allocation, evidence status, and advisory findings distinct as these interactions improve.
