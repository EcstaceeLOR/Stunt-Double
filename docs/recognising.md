# Recognising a scam we have seen before

Scammers use the same kit on hundreds of addresses, with another logo on top. When a new visit looks like an earlier scam, the verdict page says so and names what they have in common.

## The fingerprint

Every visit that ends in **This is a scam** leaves a fingerprint (`apps/server/src/seen-before/fingerprint.ts`):

- a sketch of the wording: 64 numbers that agree with another sketch about as often as the two texts share phrases
- everything the page asked for, in order
- the names of its pages, as numbers

None of it can be turned back into the text, and nothing of the person's message goes into it. The address is only kept as a code, to count how many different ones there were.

Two scams are related when they share at least two of these, or most of their wording. A renamed copy of one of our own traps has to match the original, and no two different traps may match each other. Both are tested.

## What it may do

It supports a verdict and never decides one. `apps/server/src/verdict/rules.ts` leaves it out when it counts the warnings that a verdict needs, so somebody can't get an honest site called a scam by copying its words into a trap.

## How long it stays

As long as the visit it came from. Deleting a visit deletes its fingerprint, and so does the 30-day clean-up.

## Search with Pinecone

This is optional. Without it, a new visit is compared with every fingerprint in our own database, which is quick for thousands of them. With it, Pinecone picks the fifty nearest and only those are compared.

1. Make a free account at [Pinecone](https://www.pinecone.io/) and an API key.
2. In the Fly dashboard, open **Sprites**, **Connectors**, and add Pinecone. Turn off **Allow all sprites** and limit it to the label `stunt-double-home`.

Home finds it within ten minutes, makes an index called `stunt-double-scams` and fills it. The key never reaches Home.

Pinecone gets each fingerprint as 512 numbers with a made-up name. It doesn't learn which visit or which site it belongs to. Our own database decides what still exists: a fingerprint that was deleted here is never used again, and is deleted at Pinecone within ten minutes. If Pinecone is away, everything is compared here, as before.

It has been tested against a stand-in for Pinecone, and not yet against Pinecone itself.
