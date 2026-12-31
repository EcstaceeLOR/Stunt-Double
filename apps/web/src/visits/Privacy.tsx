import { KEEP_DAYS, OUTSIDE_SERVICES, WATCH_DAYS } from "@stunt-double/shared/outside";
import { useEffect, useState } from "react";
import { servicesLeftOut } from "../api.ts";
import { Foot } from "../design/Foot.tsx";
import { Go } from "../design/Go.tsx";
import type { ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import "./visits.css";

interface PageProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

export function Privacy({ show, onShow }: PageProps) {
  useTitle("What we keep, and for how long");
  const [leftOut, setLeftOut] = useState<string[]>();
  useEffect(() => {
    void servicesLeftOut().then(setLeftOut);
  }, []);
  const services = OUTSIDE_SERVICES.filter(
    ({ name, optional }) => !optional || (leftOut && !leftOut.includes(name)),
  );
  const mail = services.some(({ name }) => name === "AgentMail");
  return (
    <>
      <Top show={show} onShow={onShow} />
      <main className="past plainly">
        <h1>What we keep, and for how long</h1>
        <section>
          <h2>Your visits</h2>
          <p>
            We keep the message you pasted, the film of what the Double saw, and the verdict. All of
            it is deleted after {KEEP_DAYS} days, or as soon as you delete it yourself. A locked
            backup can hold a copy for up to 7 more days.
          </p>
          <p>
            Only your browser can open them, or your account if you sign in. If you make a link to
            warn others, they see the film and the verdict. They never see your message, and the
            address is blurred. You can switch the link off whenever you like.
          </p>
          <p>
            <Go to="/visits">See, download or delete your visits</Go>
          </p>
        </section>
        <section>
          <h2>You</h2>
          <p>
            There’s no advert and nobody following you around, and you don’t need an account. If you
            do sign in, we keep your email address until you delete the account. Signing out ends it
            on our side as well, and after 30 days it ends by itself.
          </p>
          <p>
            Without an account, your browser holds one random number, so that we can find your
            visits again. If you clear your cookies, we can’t tell which ones were yours. Your
            settings stay in your browser. Only the language is sent to us, so that we can answer in
            it.
          </p>
          <p>
            We need to stop people from sending thousands of Doubles. For that, your internet
            address is turned into a code that changes every day and can’t be turned back.
          </p>
        </section>
        {mail && (
          <>
            <section>
              <h2>Emails you forward</h2>
              <p>
                We keep the forwarded words like a message you paste, and delete them the same way.
                The email itself is deleted from our mailbox once we’ve answered. We don’t write
                down your address. We only keep a code made from it, so that you alone can have the
                visit deleted.
              </p>
            </section>
            <section>
              <h2>When you keep watching a scammer</h2>
              <p>
                The mailbox belongs to the made-up person, so nothing in it is about you. What
                arrives is part of your visit and is deleted with it. The mailbox goes after{" "}
                {WATCH_DAYS} days, or as soon as you stop.
              </p>
            </section>
          </>
        )}
        <section>
          <h2>Your circles</h2>
          <p>
            People in a circle see the name you gave there and what you show them: the film and the
            verdict, and your message only if you tick that. They never see your email address or
            your other visits. When you take something down, delete the visit or leave, it’s gone
            for them too.
          </p>
        </section>
        <section>
          <h2>Who else gets something</h2>
          <dl>
            {services.map(({ name, gets, why }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{gets}</dd>
                <dd>{why}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2>Pictures</h2>
          <p>
            A QR code is read on your own device. A screenshot goes to Claude to be read, without
            the place and time your phone puts in it, and we don’t keep it.
          </p>
        </section>
      </main>
      <Foot />
    </>
  );
}
