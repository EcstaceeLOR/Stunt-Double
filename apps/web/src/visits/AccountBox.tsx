import { useState } from "react";
import { deleteAccount, signOut, type Me } from "../api.ts";
import { Go } from "../design/Go.tsx";
import { Delete } from "./Delete.tsx";

/** Leaves for the sign-in page of WorkOS, and comes back to where it says. */
export const signInAt = (to: string): string => `/sign-in?to=${encodeURIComponent(to)}`;

const leaveFor = (next: string | null): void => location.assign(next ?? "/visits");

/** Signing in is never needed. It keeps visits together across devices, and allows more of them. */
export function AccountBox({ me }: { me: Me }) {
  const [failed, setFailed] = useState(
    () => new URLSearchParams(location.search).get("sign-in") === "failed",
  );
  if (!me.signIn) return null;
  if (me.email === null)
    return (
      <section className="account" aria-label="Your account">
        <p>
          {failed
            ? "Signing in didn’t work. Nothing has changed, so try once more."
            : "Sign in to see your visits on every device, and to send more Doubles a day."}
        </p>
        <a className="plain" href={signInAt("/visits")}>
          Sign in
        </a>
      </section>
    );
  const leave = async (): Promise<void> => {
    const left = await signOut();
    if (left) leaveFor(left.next);
    else setFailed(true);
  };
  return (
    <section className="account" aria-label="Your account">
      <p>
        You’re signed in as <strong>{me.email}</strong>.
      </p>
      <Go className="plain" to="/circles">
        Your circles
      </Go>
      <button type="button" className="plain" onClick={() => void leave()}>
        Sign out
      </button>
      <Delete
        label="Delete my account"
        sure="Delete your account and every visit in it? Nobody can bring them back."
        onDelete={async () => {
          const left = await deleteAccount();
          if (left) leaveFor(left.next);
          return left !== null;
        }}
      />
      {failed && <p role="alert">Signing out didn’t work. Try again in a minute.</p>}
    </section>
  );
}
