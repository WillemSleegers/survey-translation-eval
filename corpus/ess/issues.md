# Known issues — ESS corpus

Problems spotted in `items.json` / `surveys.json` that need a decision or a fix.
Ordered roughly by how much they distort a source-vs-translation comparison.

Status key: **blocking** = will produce false findings in a translation eval,
**cleanup** = correctness or tidiness, no eval impact, **fixed** = done, kept for the record.

Issues 1, 2 and 3 are fixed. Issues 4–10 are open.

---

## 1. `instructions` mixes fielded text with translator guidance — **fixed**

Affects `a1`, `a4`, `a5`, `a6`, `b2` (5 of 7 items).

The English `instructions` hold two different kinds of content glued together: a field
instruction that really was administered, and a gloss written to guide translators. The
Dutch holds only the first kind, because national instruments don't carry translator
guidance.

| Item | EN | NL |
|------|----|----|
| `a5` | `Showcard 3 used. 'Take advantage': exploit or cheat. 'Fair': in the sense of treat appropriately and straightforwardly.` | `Toon kaart 3.` |
| `a4` | `Showcard 2 used. 'Can't be too careful': need to be wary or always somewhat suspicious.` | `Toon kaart 2.` |
| `a6` | `Showcard 4 used. The intended contrast is between self-interest and altruistic helpfulness.` | `Toon kaart 4.` |

Only the leading sentence is a translation pair. Dutch instructions run 7–37% the length
of the English, so any comparison of this field reports a massive omission on every item.

**Fixed:** the glosses moved to a new source-only `translator_guidance` field.
`instructions` now holds only administered text and is parallel across languages.

---

## 2. `b2` placeholder is unresolved on one side — **fixed**

- EN: `...the political system in [country] allows people like you...`
- NL: `...het politieke systeem in Nederland mensen zoals u...`

A faithful translation of the English emits `[land]` and gets marked wrong.

**Careful with the obvious fix.** Resolving `[country]` → `the Netherlands` in the source
would break the source's role as the shared original: translations are nested under *one*
source item, so as soon as ESS10 German is added, the same English text would need to say
`Germany`. The placeholder belongs in the source; the *resolution* belongs per-translation.

**Fixed:** `[country]` stays in the source. The resolution now lives on the fielding as
`country_name` in `surveys.json` (`ess10_nl` → `Nederland`), so it is machine-readable and
applies to every item containing the placeholder rather than being restated per item. The
prose remark was removed from `b2`'s Dutch `notes`. See the Placeholders section in
`schema.md`.

---

## 3. `b2` instructions contain corpus meta-documentation, not questionnaire text — **fixed**

```
Showcard 5 used. '[country]' is a grey-highlighted placeholder in the source
questionnaire, replaced with the fielded country's name in national versions
(e.g. 'the Netherlands').
```

Everything after the first sentence is the corpus author describing the corpus. It never
appeared in any instrument, in any mode, in front of any respondent or interviewer. It is
sitting in a field that otherwise claims to hold administered text.

**Fixed:** deleted. `b2`'s English `instructions` is now just `Showcard 5 used.`, and the
placeholder mechanism is documented in `schema.md` rather than smuggled into item data.

---

## 4. `instructions` may be paraphrase rather than verbatim — **blocking, unverified**

`Showcard 1 used.` does not read like questionnaire text; ESS source questionnaires mark
showcards with their own notation. This wording looks like the corpus author's summary.

Unverified — I have not checked either PDF. If these are paraphrases, the corpus is
presenting authored text as source material, and the same likely applies to `Toon kaart N.`

**Fix:** spot-check both PDFs, then decide whether this corpus stores text verbatim or
normalized. Whichever it is, say so in `schema.md`.

---

## 5. ESS variable name is trapped in prose — **cleanup**

`ppltrst` (`a4`), `pplfair` (`a5`), `pplhlp` (`a6`), `polintr` (`b1`) appear only inside
free-text `notes`, and are duplicated verbatim in both the source and the translation note.
`a1`, `a2` and `b2` have no variable name recorded at all.

This is ESS's stable cross-round identifier — the one ID that lets an item be traced to
every other round it appeared in. It is currently unqueryable.

**Fix:** promote to a real field on the source item; don't repeat it on translations.

---

## 6. Documented `item_id` convention doesn't match the data — **cleanup**

`schema.md` gives the convention as `<program>_<round>_<short_name>_<language>` with the
example `ess10_trstplc_en`. The data uses `ess10_a4_en`. Two mismatches: the example uses a
variable-style name where the data uses questionnaire position labels, and `trstplc` is
ESS's variable for *trust in police*, not for any item in this corpus.

**Fix:** pick position labels or variable names, then align the doc and the example to it.

---

## 7. `notes` is mostly boilerplate — **cleanup**

Every note restates provenance that `survey_id` already implies:

```
ESS Round 10 source questionnaire, Section A.
ESS Round 10 Netherlands fieldwork questionnaire, Section A.
```

The only item-specific content is the section letter, the variable name (issue 5), and
`b2`'s placeholder remark.

**Fix:** drop the boilerplate. If the section letter is worth keeping, make it a field
rather than prose.

---

## 8. `a1` uses `response_options: []` for a structured numeric answer — **cleanup**

`schema.md` defines an empty array as "open-answer", but `a1` collects hours and minutes in
fixed numeric fields — not free text. The two are indistinguishable in the current schema.

**Fix:** decide whether non-choice answer formats need their own representation.

---

## 9. `b1` omits `instructions` entirely while every other item includes it — **cleanup**

Legal per `schema.md` (it defaults to `""`), but a dashboard doing `item.instructions.length`
will throw on exactly one item.

**Fix:** normalize — always present, or always omitted when empty.

---

## 10. Response-option labels use an undocumented editorial convention — **cleanup**

`0 – You can't be too careful` joins the scale point and its anchor with a spaced en-dash.
On the real showcard these are laid out, not punctuated. The convention is applied
consistently in both languages, so it doesn't distort comparison — but it is an editorial
addition presented as source text.

**Fix:** document it in `schema.md` as a corpus convention.

---

## Not issues — deliberate adaptations, leave alone

These look like mismatches and are not. ESS translations follow TRAPD and are adapted for
measurement equivalence, so a literal match is the wrong target.

- **`a4`** — English opens with `Using this card, generally speaking...`; Dutch moves the
  card reference to the end (`...aan de hand van deze kaart`). Reordering, same content.
- **`a5`** — English embeds `Using this card,` as an opening clause; Dutch promotes it to
  its own sentence (`Wilt u nu deze kaart gebruiken?`).
- **`a6`** — English closes with `Please use this card.`; Dutch closes with
  `Wilt u nu gebruik maken van deze kaart?`.

Do not "fix" these into literal parallels. Doing so would make the gold worse, not better.
