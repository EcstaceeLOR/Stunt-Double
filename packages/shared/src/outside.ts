/**
 * Everyone outside Stunt Double who gets to see something, and what. The privacy page is made from
 * this, and a test fails when the code talks to anyone who is not on it.
 */
export interface OutsideService {
  name: string;
  /** How the code reaches them: a host name, or what Fly calls the connector. */
  reachedAt: string[];
  gets: string;
  why: string;
  /** Whoever runs the site can do without it. Then the page doesn’t name it. */
  optional?: true;
}

export const OUTSIDE_SERVICES: OutsideService[] = [
  {
    name: "Fly.io",
    reachedAt: ["api.sprites.dev", "sprite.internal"],
    gets: "Everything, because our computers are theirs. Your visits are stored there.",
    why: "It runs this site, and every Double.",
  },
  {
    name: "Anthropic, who make Claude",
    reachedAt: ["Claude"],
    gets: "What the Double sees on the page, and the message you pasted, after we take out names, email addresses and long numbers we recognise. A screenshot you send us goes there whole.",
    why: "Claude plays the part of the target, explains the verdict and reads screenshots. Anthropic may keep what it gets for 30 days.",
  },
  {
    name: "Deepgram",
    reachedAt: ["Deepgram"],
    gets: "The lines that are read out in the film. They say what the Double did and what it was asked for, with addresses left out.",
    why: "It turns them into a voice. This only happens when a film is opened with its sound on.",
    optional: true,
  },
  {
    name: "Tigris",
    reachedAt: ["Tigris"],
    gets: "A locked copy of all visits every night. Only whoever runs this site can open it.",
    why: "So that your visits survive if our computer breaks. Each copy is written over after a week.",
    optional: true,
  },
  {
    name: "Pinecone",
    reachedAt: ["Pinecone"],
    gets: "Numbers that say how a confirmed scam works. They can’t be turned back into its words, and nothing about you is in them.",
    why: "It finds scams that work the same way. Deleting a visit deletes its numbers too.",
    optional: true,
  },
  {
    name: "Box",
    reachedAt: ["Box"],
    gets: "The evidence file and the film of a scam, if you ask for them. We lock both before they go there, so Box can’t read them.",
    why: "It keeps them until you delete the visit. Then we throw away the only key, and nobody can open them again.",
    optional: true,
  },
  {
    name: "WorkOS",
    reachedAt: ["api.workos.com"],
    gets: "Your email address and when you signed in, if you sign in. Never anything about your visits.",
    why: "It checks that it’s really you, so we never see a password. You don’t need an account to send a Double.",
    optional: true,
  },
  {
    name: "AgentMail",
    reachedAt: ["AgentMail"],
    gets: "Any email you forward to us, and our answer. Both are deleted there once you have your answer. Also what scammers write to a made-up person, if you ask us to keep watching.",
    why: "It runs our mailboxes. If you do neither, it gets nothing.",
    optional: true,
  },
  {
    name: "The maker of your browser",
    reachedAt: [
      "fcm.googleapis.com",
      "push.services.mozilla.com",
      "push.apple.com",
      "notify.windows.com",
    ],
    gets: "An empty message when your visit is over. It doesn’t say what happened, or where.",
    why: "It’s the only way to a notification. This only happens if you ask for one.",
  },
  {
    name: "The site behind the link",
    reachedAt: [],
    gets: "The link and the made-up details of the Double. If the link has your name, email address or phone number in it, we swap those for made-up ones. Your internet address never gets there.",
    why: "The Double has to open it to see what it does. If a link was made just for you, its sender can tell that someone opened it.",
  },
  {
    name: "Public records of web addresses",
    reachedAt: ["rdap.org"],
    gets: "The name of the site, such as example.com, and the number of the computer it’s on. Not the rest of the link.",
    why: "They say when the site was registered, and who can take it down.",
  },
];

/** How long a visit is kept, unless whoever runs the server chose otherwise. */
export const KEEP_DAYS = 30;

/** How long a scammer’s next emails are collected, if somebody asks for that. */
export const WATCH_DAYS = 7;

/** How many days a share link can work for. */
export const SHARE_DAYS = [1, 7, 30] as const;
