import type { Share } from "@stunt-double/shared";
import { SHARE_DAYS } from "@stunt-double/shared/outside";
import { useEffect, useState } from "react";
import { getCase, makeShare, stopShare } from "../api.ts";
import type { Look } from "../case/VisitPage.tsx";
import { Go } from "../design/Go.tsx";
import { locale } from "../words/language.ts";
import { Shared } from "./SharedPage.tsx";
import "./share.css";

/** The shared page exactly as others will see it, with the controls to share it on top. */
export function SharePage({ id, ...look }: Look & { id: string }) {
  return (
    <div className="preview">
      <Controls id={id} />
      <Shared {...look} from={`/cases/${id}/shared`} />
    </div>
  );
}

/** Phones have a share menu of their own. Many computers don’t. */
const CAN_SEND: boolean = "share" in navigator;
const DAYS = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });

function Controls({ id }: { id: string }) {
  const [share, setShare] = useState<Share | null>();
  const [days, setDays] = useState<(typeof SHARE_DAYS)[number]>(7);
  const [said, setSaid] = useState("");
  useEffect(() => {
    let here = true;
    void getCase(id).then((view) => {
      if (here) setShare(view?.share ?? null);
    });
    return () => {
      here = false;
    };
  }, [id]);

  const link = share ? `${location.origin}/s/${share.id}` : "";
  const make = async (): Promise<void> => {
    const made = await makeShare(id, days);
    setShare(made);
    setSaid(made ? "" : "That didn’t work. Try again in a minute.");
  };
  const stop = async (): Promise<void> => {
    if (await stopShare(id)) {
      setShare(null);
      setSaid("The link is off. It stopped working for everyone.");
    } else setSaid("The link is still on. Try again in a minute.");
  };
  const send = async (): Promise<void> => {
    try {
      if (CAN_SEND) await navigator.share({ url: link });
      else {
        await navigator.clipboard.writeText(link);
        setSaid("Copied. Paste it into your chat.");
      }
    } catch {
      // Closing the share sheet is not a problem worth a message.
    }
  };

  return (
    <section className="sharing" aria-label="Sharing">
      <div>
        <h2>
          {share ? "Anyone with this link can see this page." : "This is what others will see."}
        </h2>
        <p>
          {share
            ? `It works until ${DAYS.format(share.expiresAt)}.`
            : "Your message is left out, and the address is blurred so nobody can go there."}
        </p>
      </div>
      {share ? (
        <div className="controls">
          <input
            readOnly
            value={link}
            aria-label="Link to share"
            onFocus={(e) => e.target.select()}
          />
          <button type="button" className="go" onClick={() => void send()}>
            {CAN_SEND ? "Send it" : "Copy the link"}
          </button>
          <button type="button" className="plain" onClick={() => void stop()}>
            Switch it off
          </button>
        </div>
      ) : (
        <div className="controls">
          <label>
            It works for{" "}
            <select
              value={days}
              onChange={(e) => setDays(SHARE_DAYS.find((n) => n === Number(e.target.value)) ?? 7)}
            >
              {SHARE_DAYS.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 day" : `${n} days`}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="go"
            disabled={share === undefined}
            onClick={() => void make()}
          >
            Make a link
          </button>
          <Go className="plain" to={`/case/${id}`}>
            Go back
          </Go>
        </div>
      )}
      <p role="status">{said}</p>
    </section>
  );
}
