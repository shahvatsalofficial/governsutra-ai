# GovernSutra AI - logo and brand specification (v1.0, proposal for owner approval)

**Repo / product:** shahvatsalofficial/governsutra-ai (GovernSutra AI, CLI v0.2.2, npm `governsutra-ai`). Files: Google Drive, Work / Open-Source / GovernSutra AI (svg, png, jpeg, ico, brand-kit.html, tokens). Same family as the other Sutra marks (rounded square, stitched seam, a thread). Own colour family: **plum** (others: rose, rust, teal, green, blue, indigo, graphite + lime).

## Concept
G is drawn as one line (govern). A dotted **thread** (the sutra) leaves the end of the G and joins a **diamond seal with a dot**: a record that is sealed and can be checked. The seal is joined on purpose: in GovernSutra nothing counts until it is sealed (SHA-256 seal, hash-chained audit log). The seal is a diamond, not a ring, so the mark never reads as the word "Go" (the programming language). Avoids shield, padlock, scales, gavel and robot clichés. Reads at 16 px (favicon drawing: bigger G only).

## Geometry (64 x 64 grid)
- Frame: 64 x 64, radius 15, gradient 135 degrees #5B2C83 to #8B4FC2.
- Seam: inset 4.5, 55 x 55, radius 11, stroke 1.2, dash 2.6 / 3.4, Lilac at 50% (round caps).
- G: `M29.39 23.19 A11.5 11.5 0 1 0 33.5 32 H23` (centre 22,32, radius 11.5), stroke 5, round caps and joins, white.
- Thread: `M36 32 H40.4`, stroke 2.4, dash 1.2 / 2.6, round caps, Lilac.
- Seal: diamond `M47.5 26.4 L53.1 32 L47.5 37.6 L41.9 32 Z`, stroke 2.8, round join, Lilac. Dot: centre (47.5, 32), radius 1.6, Lilac.
- Small size (favicon, under 24 px): no seam, no thread, no seal. G: `M42.2 19.6 A17 17 0 1 0 49 32 H33`, stroke 8.
- Glyph only (no frame): viewBox `6 15 50 34`.
- Maskable / app icon: full-bleed square, artwork scaled to 80% (Android).
- On dark: square gradient #E4D0FA to #C9A0F5, G and seam in Deep, thread and seal in Plum.
- White knock-out: white outline frame (stroke 2), white seam, G, thread and seal.
- Mono: one colour via currentColor, glyph punched out with a mask.

## Colours
| Name | Hex | Use | Contrast |
|---|---|---|---|
| Govern Plum | #5B2C83 | Primary; links and buttons on light | white on Plum 9.85:1; Plum on Paper 9.36:1 |
| Thread Orchid | #8B4FC2 | Gradient end; large graphics only | white on Orchid 5.26:1 (not for body text) |
| Seal Lilac | #E4D0FA | Thread, seal, seam; light mark on dark | Lilac on Deep 13.63:1 |
| Glow | #C9A0F5 | Accent text on dark | Glow on Deep 9.11:1 |
| Ink | #170F20 | Text on light | Ink on Paper 17.73:1 |
| Paper | #FBF8FE | Light background | |
| Deep | #100A18 | Dark background, Mix header, code panels | Fog on Deep 16.57:1 |
| Fog | #F1EAF9 | Text on dark | |
Never use Plum text on Deep (1.98:1); use Glow. Severity colours (critical, high, medium, low, info) are separate and never used for the logo. Contrast computed with the WCAG formula.

## Wordmark
"Govern" Inter Bold 700 in Ink (light) or Fog (dark); "Sutra" Inter Regular 400 in Plum (light) or Glow (dark); "AI" Inter SemiBold 15 px at the 34 px lockup, raised to the cap height, same colour as "Sutra"; tracking -0.6 at 34 px; all white for the white lockup. Text is outlines in every SVG (no font needed). Write "GovernSutra AI" in text, never "Governsutra" or "GOVERNSUTRA".

## Files
| File | Use |
|---|---|
| svg/logo-mark.svg, logo-mark-on-dark.svg, logo-mark-white.svg, logo-mark-mono.svg | Mark: colour, dark, white, one colour |
| svg/logo-glyph-plum / -white / -black / -on-dark.svg | Glyph only, transparent, no frame |
| svg/logo-horizontal-light / -dark / -white.svg | Mark + wordmark lockups |
| svg/favicon.svg, favicon.ico (16/32/48), png/favicon-16/32/48/64.png, png/apple-touch-icon-180.png | Small sizes |
| svg/icon-maskable.svg, png/icon-192.png, png/icon-512-maskable.png | PWA and Android |
| svg/social-card.svg, png/ + jpeg/ social-card 1200x630, github-social-preview 1280x640 | Open Graph, Twitter, GitHub |
| png/ | Transparent PNG: marks 256, 512, 1024; on-dark 512, 1024; white 512, 1024; mono black 512; glyphs 1024; lockups 600 and 1200 (light, dark, white). Ready backgrounds: logo-mark-on-white / paper / deep / plum 1024 |
| jpeg/ | No transparency: mark on white, Paper, Deep, Plum (1024); lockups on matching backgrounds (1200); social card and GitHub preview |
| brand-tokens.css / .json | Colours and theme tokens for Pages and reports |
| brand-kit.html | Visual brand kit (works offline in any browser) |

## Themes: Auto, Light, Dark, Mix
Auto follows the device. Light = Paper background, Ink text, Plum accents. Dark = Deep background, Fog text, Glow accents. Mix = dark header, summary and code panels (Deep) over a light Paper reading area. Light logo on Light and Mix content; dark logo on Dark and on the Mix header. The choice is remembered on the device. Tokens: brand-tokens.css.

## Usage rules
- Clear space: one quarter of the mark height on every side. Minimum: mark 16 px (favicon drawing below 24 px), horizontal logo 96 px wide.
- Allowed backgrounds: Paper, white, Ink, Deep, Plum (white version). Not on busy photos, red or orange.
- Do not rotate, stretch, outline, add shadows, recolour, break the thread, move the seal, remove the seam (except favicon), or put text inside the frame.
- Alt text: "GovernSutra AI"; empty alt when the name is written next to it.

## Apply it (acceptance)
1. README header: `<picture>` with light and dark horizontal logos; alt "GovernSutra AI".
2. GitHub Pages: inline SVG header logo that follows the theme, favicon set, Open Graph card, a /brand page with downloads, colours and rules, theme switch (Auto, Light, Dark, Mix), mobile-first, tokens from brand-tokens.css.
3. HTML reports: logo in the top bar, favicon as data URI, four themes, one-colour logo in print.
4. CLI: plain-text banner on --version (honours NO_COLOR).
5. npm page, GitHub social preview, IDE adapter icons, GitHub Action branding.
6. shahvatsal.com open-source governsutra-ai page uses the same files.
7. Checks: crisp at 16, 32, 64, 256 px; right on light, dark and mix; colour-blind simulation; SVG valid, no external references, no scripts (checked: none).
Licence: project licence (Apache-2.0). Forks should use their own name and logo.

## Honest limits
Proposal until the owner approves. Exact on the 64 grid and at 16/32/48/64 px; no hand kerning in the wordmark. The 16 px favicon is a simplified drawing, by design. No trademark search was done for the name or the mark.
