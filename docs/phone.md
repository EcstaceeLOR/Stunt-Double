# On a phone

Most scams arrive on a phone, so sharing a message with Stunt Double has to be easier than tapping the link in it.

## Sharing

`apps/web/public/manifest.webmanifest` lists Stunt Double as a place to share to. Android shows it in the share menu once it is installed. It takes text, links and pictures.

What is shared goes to the page's own worker, `apps/web/public/sw.js`, and stays on the phone until the first page picks it up:

- Text sets off at once, just as if it had been pasted. If there is more than one link in it, the page asks which one.
- A picture is read first, and the person sees what it says before anything starts.

Nothing on the way opens the link. The test in `apps/web/src/phone/phone.test.ts` watches every request the phone makes.

Safari doesn't support this, so on an iPhone people copy and paste. The page **On your phone** explains both.

The worker keeps no pages. An app that shows an old version of advice about scams is worse than one that needs a connection.

## Notifications

A person can ask to be told when a visit is over. The browser is only asked for permission after they tap the button.

- The push service (Google, Mozilla, Apple or Microsoft, depending on the browser) gets an empty message. The browser then asks Home what happened, with the cookie it already has.
- The address a browser gives us has to belong to one of those four. Otherwise anyone could make Home call an address of their choice.
- The notification has the verdict in it and never the address of the site, because others can see a locked phone.
- The browser's address is deleted once the notification was read, or a day after it was sent.

The key that signs these messages is made on first start and kept in `push-key.pem` beside the database. If it is lost, a new one is made, and people only have to ask again.
