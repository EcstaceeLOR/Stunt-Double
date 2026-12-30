import { useState } from "react";

const KEY = "film-sound";

/** Whether films have sound. Remembered, for people who always watch without. */
export function useSound(): [boolean, () => void] {
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== "off";
    } catch {
      return true;
    }
  });
  const turn = (): void => {
    setSound(!sound);
    try {
      localStorage.setItem(KEY, sound ? "off" : "on");
    } catch {
      // Not remembered, but it still works for now.
    }
  };
  return [sound, turn];
}
