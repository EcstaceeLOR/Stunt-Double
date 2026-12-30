import type { Overview } from "@stunt-double/shared";
import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import type { ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { enter, overview, pauseVisits, type Asked } from "./owner-api.ts";
import { Runs } from "./Runs.tsx";
import "../visits/visits.css";
import "./owner.css";

const REFRESH_MS = 10_000;
const count = (n: number, one: string, more: string): string => (n === 1 ? one : `${n} ${more}`);
const usd = (amount: number): string => `$${amount.toFixed(2)}`;

function headline({ alerts, paused }: Overview): string {
  if (alerts.length > 0) return count(alerts.length, "One thing needs you.", "things need you.");
  return paused ? "The show is paused." : "All quiet backstage.";
}

/** For whoever runs the server. Says how visits are going, and nothing about what they were. */
export function Owner({ show, onShow }: { show: ShowTime; onShow: (show: ShowTime) => void }) {
  const [asked, setAsked] = useState<Asked>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let here = true;
    const look = async (key: string): Promise<void> => {
      const found = await (key ? enter(key) : overview());
      if (here) setAsked(found);
    };
    const key = location.hash.slice(1);
    // The key should not stay in the address, where someone could read it over a shoulder.
    if (key) history.replaceState(null, "", location.pathname);
    void look(key);
    const timer = setInterval(() => {
      if (!document.hidden) void look("");
    }, REFRESH_MS);
    return () => {
      here = false;
      clearInterval(timer);
    };
  }, []);

  useTitle("Backstage");
  const now = typeof asked === "object" ? asked : undefined;
  const pause = useCallback(async (): Promise<void> => {
    if (!now) return;
    setBusy(true);
    setAsked(await pauseVisits(!now.paused));
    setBusy(false);
  }, [now]);

  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main>
        <section className="past backstage">
          <h1 aria-live="polite">
            {now ? headline(now) : asked === "offline" ? "We can’t reach the server." : "Backstage"}
          </h1>
          {asked === "offline" && <p>This page keeps trying.</p>}
          {asked === "locked" && <Key onKey={async (key) => setAsked(await enter(key))} />}
          {now && (
            <>
              {now.alerts.length > 0 && (
                <ul className="alerts">
                  {now.alerts.map(({ kind, text, since }) => (
                    <li key={kind}>
                      <svg viewBox="0 0 32 32" aria-hidden="true">
                        <path d="M16 3 31 29H1z" />
                        <path className="mark" d="M16 12v8M16 24.5v.5" />
                      </svg>
                      <p>
                        {text} <small>Since {clock(since)}.</small>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="tallies">
                <p>
                  <b>{count(now.active, "One visit is going on", "visits are going on")}</b> and{" "}
                  {count(now.waiting, "one is waiting", "are waiting")}. There is room for{" "}
                  {now.atOnce} at a time.
                </p>
                <p>
                  <b>{count(now.day.visits, "One visit", "visits")} in the last 24 hours</b>{" "}
                  {count(now.day.practice, "One was", "were")} practice.{" "}
                  {count(now.day.failed, "One failed", "failed")} because of us.
                </p>
                <div>
                  <p id="money">
                    <b>Claude has cost {usd(now.day.spentUsd)}</b> of the {usd(now.day.capUsd)} for
                    24 hours.
                  </p>
                  <Money spent={now.day.spentUsd} cap={now.day.capUsd} />
                </div>
              </div>
              <button
                type="button"
                className={now.paused ? "go" : "plain"}
                disabled={busy}
                onClick={() => void pause()}
              >
                {now.paused ? "Let visits start again" : "Pause all visits"}
              </button>
              {!now.paused && <p className="hint">Visits that are going on are finished first.</p>}
            </>
          )}
        </section>
        {now && <Runs runs={now.runs} release={now.release} />}
      </main>
    </>
  );
}

const clock = (at: number): string =>
  new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Money({ spent, cap }: { spent: number; cap: number }) {
  const part = cap > 0 ? Math.min(1, spent / cap) : 1;
  return (
    <div
      className="money"
      role="meter"
      aria-labelledby="money"
      aria-valuemin={0}
      aria-valuemax={cap}
      aria-valuenow={spent}
    >
      <i className={part >= 0.8 ? "nearly" : ""} style={{ width: `${part * 100}%` }} />
    </div>
  );
}

function Key({ onKey }: { onKey: (key: string) => Promise<void> }) {
  const [wrong, setWrong] = useState(false);
  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const key = new FormData(event.currentTarget).get("key");
    setWrong(false);
    await onKey(typeof key === "string" ? key : "");
    // Still here, so it did not open anything.
    setWrong(true);
  };
  return (
    <>
      <p>
        This page is for whoever runs Stunt Double. Run <code>npm run fly:owner</code> on your own
        computer and open the link it prints, or paste the key here.
      </p>
      <form className="key" onSubmit={(event) => void submit(event)}>
        <label htmlFor="key">Owner’s key</label>
        <input id="key" name="key" type="password" autoComplete="off" required />
        <button type="submit" className="go">
          Open
        </button>
        {wrong && <p role="alert">That isn’t the key.</p>}
      </form>
    </>
  );
}
