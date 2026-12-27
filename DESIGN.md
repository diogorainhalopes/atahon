# Atahon design

**Black ink, white paper, one purple.** Purple marks what is active, chosen or the main thing to do. On the screen of one manga the controls take the colour of its cover instead. The artwork is the loudest thing on every screen.

Everything below lives in code. If this file and the code disagree, the code is right and this file needs an update.

## Tokens: `src/theme`

- **Colour** (`tokens.ts`): `ink` for the canvas, `surface`, `raised` and `pressed` for what sits on it, `paper`, `muted` and `faint` for text. `accent` is the purple: the open tab, switches, choices, main buttons, progress and unread dots, never text or decoration. `danger` is only for deleting and for failures. No raw colours in components.
- **Cover colour** (`useCoverTint`): the strongest colour of a cover at a fixed lightness, so black text on it is always readable. A black and white cover gives `paper`. Use it only where one manga is the subject.
- **Shape**: artwork is cut square (`radius.cover`), controls are round. Covers sit close together, like panels on a page (`space.gutter`).
- **Type** (`type.ts`): Geologica for everything, in the app and on the website. Its firm, geometric shapes match the logo, and it covers Cyrillic, Greek and Vietnamese. The letters are wide, so titles stay small and use weight to stand out. Chapter numbers use digits of equal width.

## Components: `src/components/ui`, imported from `@ui`

Look here before making something new. Dialogs, sheets, rows, switches, choices, empty states, loading states and messages all exist.

- **`Dialog`** for a decision that has to be made now. **`Sheet`** for choices that can be tried out. **`showToast`** for something that happened, never as the only copy of an error.
- **`EmptyState`** always says what to do next, with a button when there is one.
- **Loading** has the shape of what is coming (`Skeleton`). Spinners are for buttons and the reader.
- Groups are separated by space, not by boxes.

## Motion: `src/theme/motion.ts`

Motion explains where something came from or went.

- A cover flies from the grid to its manga and back (`CoverFlight`).
- The tab marker stretches like a drop of ink on its way to the next tab.
- Sheets follow the finger. Rows close the gap when one is removed.
- Arrivals settle slowly and departures are quick. Nothing bounces, and nothing moves on its own.
- "Remove animations" in Android turns all of it off.

## Words

Short sentences in plain words, sentence case. A button names what it does ("Delete", not "OK"). An error says what failed and what to do.

## Accessibility

- Touch targets are at least 48 dp. Every icon button has a label.
- Text has a contrast of at least 4.5:1, and grows with the system font size.
- State is never shown by colour alone.

## Images

App screenshots and freely licensed manga art. No AI-generated art. The website and README may also show covers of current series, if the website's credits page lists them. The logo does not change without the owner's approval.
