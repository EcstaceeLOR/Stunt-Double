# How Stunt Double looks and talks

The product is a stunt show. A daredevil does the dangerous thing so you don’t have to, in front of a crowd that is on your side. People arrive worried or embarrassed, so the show is loud and the words are calm.

## One idea

The home page is a single stunt run. The Double jumps a row of scam messages, then rides with you as you scroll and bursts through each thing a scam asks for: a name, a card, a bank code. Everything else on the page stays quiet.

On working screens (checking, replay, history) the show steps back. The rider appears where something is happening, and nowhere else.

## Colour

All colours live in `apps/web/src/design/palette.ts`, in a day set and a night set. A test checks that text reaches WCAG AA contrast in both.

- Ink on sky for words by day, white on sky by night.
- Red is for the main action and for the stunt. There is one red button on a screen.
- Never use colour alone to say whether something is a scam. Say it in words first.

## Type

Bowlby One is for headlines only, like a show poster. Figtree is for everything else. The app serves both fonts itself, so visiting the page tells no font company about it.

## Motion

- Things move because the rider, the crowd or the visitor moved them.
- Scrolling is the throttle. Scroll back and the stunt runs backwards.
- When someone’s device asks for less motion, the page shows still pictures, one for each scene.

## Words

- Plain and short. Write “Send the Double”, not “Submit”.
- Never blame anyone for falling for a scam, or for nearly doing so.
- Say what happened, then what to do.
- Never call a link safe. If nothing bad turned up, say exactly that.
- A scam’s link is shown as plain text, never as something you can tap.
