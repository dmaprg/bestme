# Resume PDF samples

The current gallery has 12 original BestMe designs: Summit, Ledger, Meridian, Canopy, Milestone, Folio, Signal, Harbor, Fieldnote, Verge, Bridge, and Prism. They use fictional data and selectable text. Layout references include the common categories described on [Resume.io's public gallery](https://resume.io/resume-templates); no third-party template, document, screenshot, or sample text is bundled.

The original ten BestMe samples are retained for existing saved versions. Use **Resume Studio → Preview → Save sample PDF** for the active template. For custom templates, BestMe generates the sample from the inferred layout and fictional data.

With the project's dependencies installed, regenerate them from the repository root:

```shell
npm exec -- electron resources/templates/generate.mjs
```

Append `--designs-only` to regenerate the current 12 gallery samples without touching the legacy files.

The generator uses the same HTML as BestMe's local PDF export. Use a machine with a Simplified Chinese font installed when regenerating the Chinese sample.
