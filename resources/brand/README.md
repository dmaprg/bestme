# BestMe icons

- **Official:** [Deep Green](../BestMe-07-gold-green-deep-bowls.png) is published as [`icon.png`](../icon.png) for the application, window, and tray.
- **Sidebar:** [BestMe-interface.png](../BestMe-interface.png) pairs the original gold tile with a larger B and a smaller leaf shifted further right.
- **Original:** The previous application icon is archived as [BestMe-original.png](../BestMe-original.png).
- **A / Rise:** [01-rise.svg](01-rise.svg) pairs the ivory B with a smooth gold takeoff arc.
- **B / Renew:** [02-renew.svg](02-renew.svg) pairs the ivory B with a mahogany-red autumn leaf pointing up and to the right.

After `npm ci`, run `node scripts/make-icon.mjs` to publish the selected app icon and `node resources/brand/render-renew-variants.mjs --interface` to regenerate the sidebar art. `node resources/brand/render-preview.mjs` regenerates the first two SVG designs and their earlier comparison sheet if needed.

Renew also has three serif variants: [Forest Serif](../BestMe-03-renew-serif.png), [Gold Autumn](../BestMe-04-renew-gold.png), and [Gold Green](../BestMe-05-renew-gold-green.png). Run `node resources/brand/render-renew-variants.mjs` to regenerate them and the [four-way comparison](../BestMe-renew-variants.png). The variants scale the glyph from `BestMe-original.png` to Renew's original letter height and share a symmetric rounded square and a smooth-edged leaf.

The [Gold Green study](../BestMe-gold-green-variants.png) shifts the leaf 16 px to the right on each of four new variants. The bowls keep the original ink, use a darker green, match the leaf's main green, or use navy; the stem stays unchanged. Run `node resources/brand/render-renew-variants.mjs --gold-green-study` to regenerate only the four new icons and their comparison.
