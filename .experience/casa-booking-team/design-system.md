# Casa Home design system for calendar and people section

Source: existing Casa `src/styles.css`, current Home rhythm, and dark mode tokens.

- Body font: DM Sans. Display font: Manrope with tight tracking and 600 weight. Small uppercase eyebrows use teal and letter spacing. Primary copy is calm and direct.
- Light: background `#f8f7f3`, surface `#fffefa`, ink `#1d3331`, muted `#61736f`, line `#d7e1dc`, teal `#62b9bd`, dark teal `#1c7f84`, soft sage `#edf3ed`. Dark: background `#101b1c`, surface `#172729`, ink `#edf5ee`, muted `#abc0bc`, line `#34504e`, teal `#7bc7c8`.
- Wide layouts use a max 1380px wrapper with generous spacing. Below 800px, adjacent copy and interactive art stack in one column. No horizontal page overflow at 390px.
- Buttons, cards and form inputs have clear selected, hover and keyboard focus states. Primary actions are rounded pills and at least 56px tall. Calendar dates and times use the same teal emphasis as the site.
- Motion is restrained and functional. The people ring may move slowly but must stop on hover/focus and be static under reduced motion. Booking state remains understandable without animation.
- Truthful content: appointments are pending until the team confirms; WhatsApp is a visitor-initiated continuation; portraits are illustrative and cannot be presented as named staff.
