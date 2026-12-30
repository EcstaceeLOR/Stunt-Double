import type { Invitation } from "@stunt-double/shared/circle";
import { useEffect, useState, type SubmitEvent } from "react";
import { whoAmI } from "../api.ts";
import { Foot } from "../design/Foot.tsx";
import type { ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { goTo } from "../route.ts";
import { signInAt } from "../visits/AccountBox.tsx";
import { invitation, join } from "./circles-api.ts";
import { Helmet } from "./Helmet.tsx";
import "../visits/visits.css";
import "./circles.css";

interface PageProps {
  code: string;
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** Says what joining means before anybody does it. */
export function JoinPage({ code, show, onShow }: PageProps) {
  useTitle("Join a circle");
  const [found, setFound] = useState<Invitation | "guest" | "gone">();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let here = true;
    const look = async (): Promise<Invitation | "guest" | "gone"> => {
      if ((await whoAmI())?.email === null) return "guest";
      const asked = await invitation(code);
      return "ok" in asked ? asked.ok : "gone";
    };
    void look().then((seen) => {
      if (here) setFound(seen);
    });
    return () => {
      here = false;
    };
  }, [code]);
  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const as = new FormData(event.currentTarget).get("as");
    void join(code, typeof as === "string" ? as.trim() : "").then((done) => {
      if ("ok" in done) goTo("/circles");
      else setProblem(done.no);
    });
  };

  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past circles">
        <h1>{typeof found === "object" ? `Join ${found.circle}` : "Join a circle"}</h1>
        {found === undefined && <p>Finding the invitation.</p>}
        {found === "gone" && (
          <p>This invitation doesn’t work any more. Ask whoever sent it for a new one.</p>
        )}
        {found === "guest" && (
          <>
            <p>Somebody would like to look out for you, and you for them. Sign in to see who.</p>
            <a className="go" href={signInAt(`/join/${code}`)}>
              Sign in
            </a>
          </>
        )}
        {typeof found === "object" && (
          <>
            <ul className="crew">
              {found.members.map((name, n) => (
                <li key={`${name} ${String(n)}`}>
                  <Helmet name={name} nth={n} you={false} />
                </li>
              ))}
            </ul>
            {found.joined ? (
              <button type="button" className="go" onClick={() => goTo("/circles")}>
                You’re in it already
              </button>
            ) : (
              <form className="start" onSubmit={submit}>
                <p>
                  They see your name and whatever you choose to show them. They can’t see your
                  visits, your messages or your email address. You can leave at any time.
                </p>
                <label>
                  What they call you
                  <input name="as" required maxLength={40} autoComplete="given-name" />
                </label>
                <button className="go">Join</button>
                <p role="alert">{problem}</p>
              </form>
            )}
          </>
        )}
      </main>
      <Foot />
    </>
  );
}
