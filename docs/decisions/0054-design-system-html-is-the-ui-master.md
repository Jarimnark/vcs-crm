# ADR-0054: `docs/design-system.html` is the UI master; three breakpoints, tablet icon rail

- **Status:** Accepted 2026-12-05 (KK signed off the Foundations section and all 11 new v0.1 values)
- **Date:** 2026-12-05
- **Deciders:** KK
- **Phase:** Product / UI
- **Related:** [ADR-0038](0038-responsive-web-desktop-first.md) (responsive web), 0048–0051 (prototype records, not yet written), [ADR-0053](0053-owner-answers-visibility-edit-rights-scope.md)

## Context

The UI existed in three places that had started to disagree:

- the Claude Desktop prototype (`docs/prototype/`), which predates ADR-0053;
- the token list in `prototype-reference.md`;
- the ported React components and `vcs.css`.

The prototype also designed only phone (390 px) and desktop. The code used ad-hoc cut-offs (760 px, 768 px, a 520 px container rule), and nothing defined tablet.

## Decision

1. **`docs/design-system.html` is the UI master.** It is one standalone HTML file with its own copy of the styles. A design change is made there first; `src/components/vcs/vcs.css` and the components follow. Its *Token source* section prints the canonical `:root` block to copy.
2. **It covers UI only:** foundations, components with states, and layout patterns. The data model stays in `02-data-model.md`, and screen behaviour stays in `01-user-flows.md` and `07-api.md`.
3. **Breakpoints, mobile-first:** phone `< 600`, tablet `600–1023`, desktop `≥ 1024` px.
4. **Tablet shell:** a 64 px icon-only nav rail with tooltips, and two columns where they fit. Phone uses a top header and a bottom tab bar; desktop uses the 216 px rail.
5. **It follows current decisions,** not the prototype, where the two differ (ADR-0053).
6. **Font: IBM Plex Sans Thai** for the app, kept after comparing six Thai fonts on 2026-12-05 (the comparison stays in the file under *Fonts considered*). No italics; emphasis is by weight. The quotation PDF stays on Sarabun.
7. Built in three reviewed steps: Foundations → Components → Layout patterns.

## Consequences

- iPad landscape gets the desktop layout, so anything used on the move keeps 44 px touch targets at every width.
- `vcs.css` and `globals.css` move to these three breakpoints; the old 760 and 768 px cut-offs go.
- `prototype-reference.md` is deleted once the Components section exists.
- New tokens from v0.1 (green border, disabled ink, scrim, spacing 20/32/48, shadow names, shell sizes, phone page title) are accepted; the file's *Review* section shows each one in use.
