# How Stunt Double looks and talks

The product is a stunt show. A daredevil does the dangerous thing so you don’t have to, in front of a crowd that is on your side. People arrive worried or embarrassed, so the show is loud and the words are calm.

## One idea

The home page is a single stunt run. The Double jumps a row of scam messages, then rides with you as you scroll and bursts through each thing a scam asks for: a name, a card, a bank code. Everything else on the page stays quiet.

On working screens (checking, replay, history) the show steps back. The rider appears where something is happening, and nowhere else.

## Colour

All colours live in `apps/web/src/design/palette.ts`, in a day set and a night set. A test checks that text reaches WCAG AA contrast in both.

- Ink on sky for words by day, white on sky by night.
- What passes behind white words, such as clouds and rays, has to be dark. The same test checks that.
- Red is for the main action and for the stunt. There is one red button on a screen.
- Never use colour alone to say whether something is a scam. Say it in words first.

## Type

Bowlby One is for headlines only, like a show poster. Figtree is for everything else. The app serves both fonts itself, so visiting the page tells no font company about it.

## Motion

- Things move because the rider, the crowd or the visitor moved them.
- Scrolling is the throttle. Scroll back and the stunt runs backwards.
- When someone’s device asks for less motion, the page shows still pictures, one for each scene.

## For everyone

People who get targeted most are often older, or don’t see, hear or move well. `apps/web/src/accessible.test.ts` checks all of this for every change.

- Everything works with a keyboard. A new page starts at its title, and “Show me” takes the keyboard along to the film.
- A screen reader hears each step as it happens, then the verdict. “Read the film instead” has every line in writing.
- Text sizes are in `rem`, so they follow the visitor’s own setting. Nothing is cut off or covered at 400% zoom or with letters twice as big.
- **Settings** has the time of day, less movement, silent films and the country for phone numbers. They stay in the browser.

## Words

- Plain and short. Write “Send the Double”, not “Submit”.
- Never blame anyone for falling for a scam, or for nearly doing so.
- Say what happened, then what to do.
- Never call a link safe. If nothing bad turned up, say exactly that.
- A scam’s link is shown as plain text, never as something you can tap.
