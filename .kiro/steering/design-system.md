---
inclusion: fileMatch
fileMatchPattern: ["src/ui/**/*", "src/styles/**/*", "src/render/**/*"]
---

# Design system: "The Haunted Picture Palace"

The app itself looks like an abandoned 1920s movie palace at night: the user is the projectionist.

- **Palette:** near-black velvet `#0d0b0a`, nitrate cream `#efe6d2`, tarnished gold `#b8913f`, curtain crimson `#6e1414`, ghost silver `#c9c9c9`.
- **Type:** display "Limelight", headings "Poiret One", body "Cormorant Garamond". Generous letter-spacing on display text.
- **Frame:** the preview sits inside a theatre proscenium with red curtains that part when a film is loaded; a flickering projector beam lights the screen.
- **Intertitle cards:** black card, thin double gold Art Deco border with corner ornaments, centered cream serif text, max ~12 words per card.
- **Motion:** subtle film flicker and dust specks on the UI chrome; respect `prefers-reduced-motion` (turn all flicker off).
- **Spooky but usable:** Halloween mood comes from light, dust and ghosts in the curtain; controls stay clear, high-contrast (WCAG AA), keyboard accessible, with visible focus rings.
- Never use copyrighted characters, logos or film stills.
