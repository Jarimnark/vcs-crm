# Prototype reference — extracted from [`prototype/vcs-crm-ds-prototype.html`](prototype/vcs-crm-ds-prototype.html)

> **Interim.** Being absorbed into [`design-system.html`](design-system.html); delete this file once its Components section is done. Until then: source of truth is the prototype file and [`07-api.md`](07-api.md). Where the prototype disagrees with [ADR-0053](decisions/0053-owner-answers-visibility-edit-rights-scope.md) (expense step, meeting scope, required account on meetings), the ADR wins.

## Pages in the artifact (14 boards, in page_order)

| # | Title | Role |
|---|---|---|
| 00 | VCS CRM · Phone app | Overview board embedding phone pages |
| 01 | VCS CRM · Desktop app | Overview board embedding desktop pages |
| 02 | Phone · My Tasks | Home — sections + waiting/quiet strips |
| 03 | Desktop · My Tasks | Same, two-column layout |
| 04 | Phone · Log a meeting | Full form + inline expense sheet |
| 05 | Desktop · Log a meeting | Same, desktop width |
| 06 | Phone · Project detail | Hero + tabs (Overview, Quotations, Orders, Activity, …) |
| 07 | Desktop · Project detail | 3-column MoneyStat + tabbed section + Timeline |
| 08–13 | Home options A–F | Six phone-home variants — **Option A chosen** (summary cards: "Quotations awaiting client" + "Open projects gone quiet" below the task sections, matching the desktop) |

## Design tokens (from `<style data-dc-design-system-vars>`)

```css
:root{
  --brand-navy:#0f2a52;   --brand-navy-700:#18396b;
  --brand-blue:#1b4f9c;   --brand-blue-hover:#163f7d;
  --rail-text:#c9d4e5;    --blue-tint:#e3eaf5;    --blue-border:#a9bedf;
  --signal-red:#c8102e;   --red-tint:#fdf1f1;     --red-border:#f0c2c4;
  --warn-amber:#b45309;   --amber-tint:#fef4e2;   --amber-border:#f3d19e;
  --success-green:#1e7a46;--green-tint:#e6f4ec;
  --surface-page:#f3f5f8; --surface-card:#ffffff; --surface-subtle:#f6f8fb;
  --border:#dce1e8;       --border-strong:#c9d1dc;--divider:#eef1f5;
  --ink:#16202e;          --ink-muted:#556173;    --neutral-tag:#eef0f3;
  --space-1:4px; --space-2:8px; --space-3:12px; --space-4:16px; --space-6:24px; --space-7:28px;
  --radius-sm:3px; --radius-md:4px; --radius-lg:6px; --radius-pill:10px;
  --row-min:48px; --tap-min:44px; --rail-width:216px;
  --font-sans:"IBM Plex Sans Thai", system-ui, sans-serif;
  --text-page-title:600 22px/30px var(--font-sans);
  --text-section-label:600 12px/16px var(--font-sans);
  --text-row-title:500 14px/20px var(--font-sans);
  --text-row-title-mobile:500 16px/22px var(--font-sans);
  --text-body:400 14px/20px var(--font-sans);
  --text-meta:400 13px/18px var(--font-sans);
  --text-number:500 14px/20px var(--font-sans);
}
```

Font loaded from `https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&display=swap`.

## Design-system components (from `@ds-bundle` manifest)

41 components, namespaced `VcsDs.*`:

```
Button, Tag, CountBadge, Money, Progress, StatusBadge,
SectionPanel, TaskRow, ListRow, FieldList, SearchField,
NavRail, MobileHeader, MobileTabBar, FilterChips, FilterSelect, FilterToggle, Toast,
Field, TextInput, TextArea, Segmented, PickerField, TokenList, Stepper, Disclosure,
Sheet, Banner, PhotoField, ActionBar, Pagination, Tabs,
MoneyStat, ContactCard, Timeline, LineItem, ProgressLadder, Select, DataTable,
FileDrop, MarginBar, Icon
```

CSS class prefix is `.vcs-`. The desktop shell wraps everything in `<div class="vcs-root">`.

## Shell shape

- **Desktop:** flex-wrap, `NavRail` on the left (`flex: 1 1 216px`) + `<main>` (`flex: 999 1 560px`, padding `20px 28px 48px`, gap `16px`).
- **Phone (390×844):** `MobileHeader` at top, scrollable body in the middle, `MobileTabBar` at bottom.
- Page background `#f3f5f8`; cards `#fff` with `1px solid #dce1e8` and `6px` radius.

## Page skeletons

The page templates extracted during the November review were saved to `/tmp` and are gone. Open the prototype file directly; [`design-system.html`](design-system.html) will carry the per-screen field order, labels and action placement.
