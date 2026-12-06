# ADR-0055: Buddhist-era years in the app; the PDF follows its language

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** KK
- **Phase:** Domain model / UI
- **Supersedes:** the *Dates — Christian era* part of [ADR-0031](0031-quotation-template-and-numbering.md). The rest of ADR-0031 (template, numbering) stands.
- **Revives:** the display rules of [ADR-0022](0022-buddhist-era-dates.md), changed in one place (English UI shows B.E. too)
- **Amends:** [ADR-0053](0053-owner-answers-visibility-edit-rights-scope.md) §2, project-number format

## Context

The calendar for years has changed twice:

- [ADR-0022](0022-buddhist-era-dates.md) (2026-07-29): Buddhist era (B.E.) on Thai output.
- [ADR-0031](0031-quotation-template-and-numbering.md) (2026-08-11): Christian era (C.E.) everywhere, because VCS's own quotations (QUO69054, QUO69041) print 2026.

While reviewing the design system on 2026-12-06, KK asked for all years in Thai Buddhist era. When reminded that the current quotations print 2026, KK chose: **the PDF follows its language.**

## Decision

B.E. = C.E. + 543. **Storage does not change:** dates stay Gregorian ISO 8601, and nothing stores a B.E. value except the `project_no` text.

| Where | Year |
|---|---|
| App screens (all text, lists, date pickers), English UI included | **B.E.**: `8 Dec 2569`, `08/12/2569` |
| Project number | **B.E.**: `PRJ-2569-0001` |
| Quotation PDF in Thai | **B.E.**: `8 ธันวาคม 2569` |
| Quotation PDF in English | **C.E.**: `8 December 2026` |
| CSV exports, API, file names, logs, database | **C.E. ISO** `2026-12-08`, never localised |

Rules:

1. **One shared formatter** does every date shown on screen or on a PDF. It takes the output language: screens always get B.E.; the PDF gets B.E. for Thai and C.E. for English. No code formats a date by hand, and no `toLocaleDateString` calls are spread around.
2. **The date picker is our own,** showing B.E. years. The browser's built-in date input follows the device calendar, so it shows 2026 on an English phone. Typed dates are read as `DD/MM/YYYY` in B.E.; a typed year below 2400 is taken as C.E. and converted, so `08/12/2026` still works.
3. **The project-number counter resets on 1 January, Asia/Bangkok** (unchanged). `company.project_number_year` keeps the C.E. year; only the formatted number shows B.E.
4. **The import dry-run flags years above 2400** in date columns (from ADR-0022), because the source spreadsheets will contain both.
5. Quotation numbers (`QUO69054`) are a global sequence, not a year, and do not change.

## Consequences

- `02-data-model.md`, `07-api.md` and `00-product-concept.md` examples change to `PRJ-2569-0001`.
- `docs/design-system.html` 2.2 specifies the B.E. date field and calendar.
- Code tasks: a `lib/format/date.ts` formatter and a `DateField` component, replacing the native date inputs and the `toLocaleDateString('en-GB')` call in `tasks/page.tsx`. The PDF template takes the formatter with its language.
- Dates in exported CSVs look different from the screen (2026 against 2569). The export column headers say `(ISO, C.E.)` so nobody is surprised.
