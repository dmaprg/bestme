# Resume PDF samples

- `classic-en.pdf`: Classic layout, English section headings.
- `modern-zh.pdf`: Modern layout, Simplified Chinese section headings.

Both use fictional data. They are text PDFs and can be reopened with BestMe's PDF import for a round-trip check.

The gallery and selector share 18 layouts in alphabetical order except that Modern separates Mosaic and Muse to avoid adjacent portraits. Each gallery preview uses an original [fictional profile](../../src/core/templateSamples.ts), independent of the two PDF fixtures above. Previews scale a fixed US Letter page with the same margins as PDF export. Click to apply a layout without changing your content; double-click to enlarge the sample. With the keyboard, use Enter to apply or Shift+Enter to enlarge.

The six supplied portraits are gallery samples only: Atlas (`atlas.jpg`, Marco Bell), Folio (`folio.jpg`, Daniel Park), Ledger (`ledger.jpg`, Marcus Bennett), Mosaic (`mosaic.jpg`, Ari Lane), Muse (`muse.jpg`, Ada Marin) and Relay (`relay.jpg`, Amara Silva). These names and career histories are fictional.

In Settings, upload up to three shared JPEG, PNG or WebP photos (up to 10 MB each). BestMe center-crops and saves each locally as a square JPEG up to 384 pixels wide. Select a thumbnail in **4. Preview**. Portrait layouts show the selected image in Preview, PDF and Word, or initials if no photo is set. Other layouts hide it without deleting it. Removing a photo from the library does not change saved versions. To omit a photo from a resume, remove it in Preview and save a new version. Photos are not sent to AI.

The [Enhancv gallery](https://enhancv.com/resume-templates/) informed these original designs:

| Reference | BestMe layout |
| --- | --- |
| Marketing | Harbor — navy banner and skills rail |
| Ivy League | Folio — centered serif and double rules |
| Project Manager | Relay — experience timeline |
| Tech | Orbit — skill pills and experience cards |
| ATS | Quartz — single column and compact labels |
| Government | Grove — left qualifications panel |
| Attorney | Ledger — shaded section headings |
| Modern / Professional | Ember — offset section labels |
| Formal | Summit — right-aligned masthead |
| Clean | Linen — warm serif and inset headings |
| Actor | Muse — oval portrait and rose header |
| Bartender | Atlas — rectangular portrait and dark sidebar |
| UX Designer | Mosaic — pastel blocks |
| Healthcare | Pulse — cross markers and outlined skills |
| Advertising | Prism — geometric color bands |
| One-page | Index — numbered sections |

With the project's dependencies installed, regenerate the two PDF fixtures from the repository root:

```shell
npm exec -- electron resources/templates/generate.mjs
```

The generator uses the same HTML as BestMe's local PDF export. Use a machine with a Simplified Chinese font installed when regenerating the Chinese sample.
