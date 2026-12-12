# Resume PDF samples

- `classic-en.pdf`: Classic layout, English section headings.
- `modern-zh.pdf`: Modern layout, Simplified Chinese section headings.

Both use fictional data. They are text PDFs and can be reopened with BestMe's PDF import for a round-trip check.

With the project's dependencies installed, regenerate them from the repository root:

```shell
npm exec -- electron resources/templates/generate.mjs
```

The generator uses the same HTML as BestMe's local PDF export. Use a machine with a Simplified Chinese font installed when regenerating the Chinese sample.
