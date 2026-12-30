import type { CaseView } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import { useEffect, useState } from "react";
import { act, deleteVisit, isOver, send, watchCase, whoAmI } from "../api.ts";
import { Go } from "../design/Go.tsx";
import { canTell, tellMe } from "../phone/worker.ts";
import { goTo } from "../route.ts";
import { Delete } from "../visits/Delete.tsx";
import { Afterwards } from "./Afterwards.tsx";
import { headlineOf, STAGES, stagesDone, type Headline } from "./headline.ts";
import { ProofFile } from "./ProofFile.tsx";
import { AlreadyGave, VisitPage, type Look } from "./VisitPage.tsx";

const LOADING: Headline = { title: "Finding your visit.", text: null };
const MISSING: Headline = {
  title: "There’s no visit here.",
  text: "It may have been deleted, or it was made in another browser.",
};

/** A visit as the person who started it sees it, from the first second on. */
export function CasePage({ id, ...look }: Look & { id: string }) {
  const [view, setView] = useState<CaseView>();
  const [missing, setMissing] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(
    () =>
      watchCase(id, {
        onView: setView,
        onMissing: () => setMissing(true),
        onLine: setOnline,
      }),
    [id],
  );

  const over = missing || (view !== undefined && isOver(view));
  const link = view?.link.decision === "refuse" ? undefined : view?.link;
  const waiting = view && !over && view.status !== "awaiting_confirmation";
  return (
    <VisitPage
      {...look}
      headline={missing ? MISSING : view ? headlineOf(view) : LOADING}
      visit={missing ? undefined : view}
      from={`/cases/${id}`}
      address={
        link ? (practiceSite(link.url) ? `${link.host}, one of our own traps` : link.host) : null
      }
      over={over}
      riding={view?.status === "running"}
      progress={waiting && <Stages view={view} />}
      others={
        <>
          {view && over && <Afterwards view={view} />}
          {view?.verdict?.outcome === "scam" && (
            <ProofFile id={id} practice={practiceSite(view.url) !== null} />
          )}
          {view?.verdict?.outcome === "scam" && (
            <section className="reasons">
              <h2>Stop it for everyone else.</h2>
              <p className="film-note">
                The companies behind this page can switch it off. We’ve written the report for them,
                and you decide whether to send it.
              </p>
              <div className="after">
                <Go className="plain" to={`/case/${id}/report`}>
                  Read the report
                </Go>
              </div>
            </section>
          )}
        </>
      }
      end={
        <>
          <a className="plain" href={`/api/cases/${id}/download`} download>
            Download this visit
          </a>
          <Delete
            label="Delete this visit"
            sure="Delete this visit, with its film? Nobody can bring it back."
            onDelete={async () => {
              const gone = await deleteVisit(id);
              if (gone) goTo("/visits");
              return gone;
            }}
          />
        </>
      }
    >
      {!online && !over && (
        <p className="offline">The connection dropped. This catches up when it’s back.</p>
      )}
      <Actions id={id} view={view} missing={missing} />
    </VisitPage>
  );
}

function Actions({
  id,
  view,
  missing,
}: {
  id: string;
  view: CaseView | undefined;
  missing: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const judged = Boolean(view?.verdict);
  useEffect(() => {
    if (judged) void whoAmI().then((me) => setSignedIn(Boolean(me?.email)));
  }, [judged]);
  const again = async (url: string): Promise<void> => {
    setBusy(true);
    const sent = await send(url);
    if (sent.to === "case") goTo(`/case/${sent.id}`);
    else setBusy(false);
  };
  if (view?.verdict)
    return (
      <div className="actions">
        {["scam", "very_suspicious"].includes(view.verdict.outcome) && <AlreadyGave />}
        <Go className="plain" to={`/case/${id}/share`}>
          {view.share ? "Sharing is on" : "Warn others"}
        </Go>
        {signedIn && (
          <Go className="plain" to={`/case/${id}/circle`}>
            Ask your circle
          </Go>
        )}
      </div>
    );
  if (missing || view?.status === "cancelled")
    return (
      <div className="actions">
        <button type="button" className="go" onClick={() => goTo("/")}>
          Check a message
        </button>
      </div>
    );
  if (view?.status === "failed")
    return (
      <div className="actions">
        <button type="button" className="go" disabled={busy} onClick={() => void again(view.url)}>
          Try again
        </button>
      </div>
    );
  if (view?.status === "awaiting_confirmation")
    return (
      <div className="actions">
        <button type="button" className="go" onClick={() => void act(id, "confirm")}>
          Send the Double anyway
        </button>
        <button type="button" className="plain" onClick={() => void act(id, "cancel")}>
          Leave it alone
        </button>
      </div>
    );
  return null;
}

function Stages({ view }: { view: CaseView }) {
  const done = stagesDone(view);
  const [stopping, setStopping] = useState(false);
  return (
    <>
      <ol className="stages">
        {STAGES.map((name, n) => (
          <li
            key={name}
            className={n < done ? "done" : n === done ? "now" : ""}
            {...(n === done ? { "aria-current": "step" as const } : {})}
          >
            {name}
            {n < done && <span className="unseen">, done</span>}
          </li>
        ))}
      </ol>
      {view.status !== "analysing" && (
        <button
          type="button"
          className="plain"
          disabled={stopping}
          onClick={() => {
            setStopping(true);
            void act(view.id, "cancel");
          }}
        >
          {stopping ? "Calling it off" : "Call it off"}
        </button>
      )}
      {canTell() && <TellMe id={view.id} />}
    </>
  );
}

/** For people who put the phone away while the Double is out. */
function TellMe({ id }: { id: string }) {
  const [state, setState] = useState<"idle" | "busy" | "on" | "off">("idle");
  const ask = async (): Promise<void> => {
    setState("busy");
    setState((await tellMe(id)) ? "on" : "off");
  };
  return (
    <>
      {(state === "idle" || state === "busy") && (
        <button
          type="button"
          className="plain"
          disabled={state === "busy"}
          onClick={() => void ask()}
        >
          Tell me when it’s back
        </button>
      )}
      <p className="told" role="status">
        {state === "on" && "You’ll get a notification."}
        {state === "off" && "Your browser said no, so keep this page open."}
      </p>
    </>
  );
}
