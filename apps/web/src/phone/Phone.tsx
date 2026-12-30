import { useSyncExternalStore } from "react";
import { Foot } from "../design/Foot.tsx";
import type { ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import "../visits/visits.css";
import { canInstall, install } from "./worker.ts";
import "./phone.css";

interface PageProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** How to get from a message to the Double without copying anything. */
export function Phone({ show, onShow }: PageProps) {
  useTitle("On your phone");
  const ready = useSyncExternalStore(canInstall.watch, canInstall.now);
  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past plainly">
        <h1>Share it, don’t tap it.</h1>
        <p>
          Put Stunt Double on your phone, and it’s one of the places you can share a message to. The
          Double sets off right away.
        </p>
        <div className="phones">
          <section>
            <h2>Android</h2>
            {ready && (
              <button type="button" className="go" onClick={() => void install()}>
                Put it on this device
              </button>
            )}
            <ol>
              <li>
                {ready ? "Or open" : "Open"} the menu of Chrome and choose <b>Add to Home screen</b>
                , then <b>Install</b>.
              </li>
              <li>
                Hold your finger on a suspicious message until you can <b>share</b> it. Don’t tap
                the link.
              </li>
              <li>
                Pick <b>Stunt Double</b>. Screenshots work too.
              </li>
            </ol>
          </section>
          <section>
            <h2>iPhone</h2>
            <p>Apple doesn’t let web apps into the share menu, so here you copy and paste.</p>
            <ol>
              <li>
                In Safari, tap the share button and choose <b>Add to Home Screen</b>.
              </li>
              <li>
                Hold your finger on the message and choose <b>Copy</b>. Don’t tap the link.
              </li>
              <li>
                Open Stunt Double, hold your finger on the box and choose <b>Paste</b>.
              </li>
            </ol>
          </section>
        </div>
      </main>
      <Foot />
    </>
  );
}
