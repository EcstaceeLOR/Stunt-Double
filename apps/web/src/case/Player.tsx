import type { CSSProperties } from "react";
import { isEnglish } from "../words/language.ts";
import type { Frame } from "./frames.ts";
import { canSpeak } from "./narrator.ts";

interface PlayerProps {
  frames: Frame[];
  at: number;
  /** The moment a real person would have lost something, or -1. */
  turn: number;
  playing: boolean;
  onPlay: () => void;
  sound: boolean;
  onSound: () => void;
  onPick: (to: number) => void;
}

export function Player({ frames, at, turn, playing, onPlay, sound, onSound, onPick }: PlayerProps) {
  const last = frames.length - 1;
  const frame = frames[at];
  if (!frame) return null;
  return (
    <div className="player">
      <button type="button" className="go" onClick={onPlay}>
        {playing ? "Pause" : "Play the film"}
      </button>
      <button type="button" className="sound" aria-pressed={sound} onClick={onSound}>
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M4 12h5l8-7v22l-8-7H4z" />
          {sound ? (
            <path className="waves" d="M21 11q4 5 0 10M25 7q7 9 0 18" />
          ) : (
            <path className="waves" d="M21 12l8 8M29 12l-8 8" />
          )}
        </svg>
        Sound
      </button>
      <div
        className="track"
        style={
          {
            "--turn": last > 0 ? turn / last : 0,
            "--at": last > 0 ? at / last : 1,
          } as CSSProperties
        }
      >
        <p className="moment">{frame.line}</p>
        {sound && !isEnglish && !canSpeak() && (
          <p className="moment">Your device has no voice for this language, so read along here.</p>
        )}
        {turn > 0 && <i className="flag" title="Where a real person would have lost out" />}
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={at}
          aria-label="Moment in the film"
          aria-valuetext={`${frame.line} ${frame.second} seconds in.`}
          onChange={(event) => onPick(event.currentTarget.valueAsNumber)}
        />
      </div>
    </div>
  );
}
