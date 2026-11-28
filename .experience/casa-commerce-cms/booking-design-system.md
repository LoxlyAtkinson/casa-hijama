# Casa booking design system

Source of truth: current Casa `src/styles.css` tokens and established home page. Applies to the booking section in light and dark modes.

- Body text: DM Sans. Display headings: Manrope, weight 600, tight letter spacing. Section heading is large and calm; eyebrow labels are small, uppercase, spaced.
- Light background `#f8f7f3`, surface `#fffefa`, ink `#1d3331`, muted `#61736f`, line `#d7e1dc`, teal action `#62b9bd` and dark teal `#1c7f84`. Dark mode uses `#101b1c` background, `#172729` surface, `#edf5ee` ink, `#abc0bc` muted, and `#7bc7c8`/`#95d8d6` teal.
- Section rhythm: generous vertical spacing, max content width 1380px, text and form in two columns on desktop and one column below 800px. Primary actions are rounded pills, at least 56px tall.
- Form: clear labels, 49px minimum inputs, visible focus ring in teal, border and surface defined by CSS variables. A selected slot has one strong teal state and remains legible in both themes.
- Content states are plain and truthful: live shared time, pending request, team confirmation, WhatsApp fallback. No automatic confirmation, medical advice, payment claim, or auto-sent message.
- Motion: quiet transitions only; reduced-motion users receive static equivalents. Content and controls are present without animation.
