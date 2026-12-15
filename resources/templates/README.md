# Resume PDF samples

- `classic-en.pdf`: Classic layout, English section headings.
- `modern-zh.pdf`: Modern layout, Simplified Chinese section headings.

Both use fictional data. They are text PDFs and can be reopened with BestMe's PDF import for a round-trip check.

The gallery and selector share 18 alphabetized layouts, including Classic and Modern. Each gallery preview uses an original [fictional profile](../../src/core/templateSamples.ts), independent of the two PDF fixtures above. Previews scale a fixed US Letter page with the same margins as PDF export. Applying a template changes the layout, not your content.

Only gallery previews use the bundled public-domain synthetic portraits from Wikimedia Commons. [Muse (`synthetic.jpg`)](https://commons.wikimedia.org/?curid=119262156) uses a studio background; [Atlas (`gan.jpg`)](https://commons.wikimedia.org/?curid=109045412) uses the whole original portrait with subdued edge colors, without a composited collar. Personal documents use initials instead.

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
