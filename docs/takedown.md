# Getting a scam taken down

A verdict protects one person. Getting the page removed protects everyone after them, so a visit that ends in **This is a scam** comes with a report.

## What is in it

`apps/server/src/takedown/report.ts` writes it. It uses no model. Every line comes from the recorded visit:

- the pages that asked for something, and the link that led there
- what each one asked for, with the time
- the checks that ended in a warning

Pages of real companies are left out, because many traps end on the real site. So is everything after the `?` in an address, and any email address inside one. The message the person pasted is never used.

Addresses are written as `hxxps://name[.]top/`, which abuse desks are used to. Mail filters would otherwise throw the report away.

## Who gets it

`contacts.ts` asks the public registers, through `rdap.org`, who hosts the site and who sold its name. The page adds Google's and Microsoft's lists of dangerous sites, the Anti-Phishing Working Group and, if the page copied a company we know, that company's own site.

## Nothing is sent by us

There is no code that sends a report. The person reads it, changes what they like, and sends it from their own email or puts it in a form. A visit to one of our own traps shows the report without anywhere to send it.
