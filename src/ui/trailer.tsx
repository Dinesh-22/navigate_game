"use client";

import { useEffect, useRef, type SyntheticEvent } from "react";

/** The launch trailer in a native dialog, which handles focus and Escape. The video is only downloaded once this opens. */
export function Trailer({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const film = matchMedia("(orientation: portrait)").matches ? "trailer-vertical" : "trailer";
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Runs inside the click that opened the dialog, so strict browsers allow sound. If refused, the controls remain.
    video.current?.play().catch(() => {});
    return () => element?.close();
  }, []);
  // "close" arrives late, so ignore one left over from an earlier mount: Strict Mode opens, closes and reopens this in development.
  const closed = (event: SyntheticEvent<HTMLDialogElement>) => { if (!event.currentTarget.open) close(); };
  return (
    <dialog ref={dialog} className="trailer" aria-label="Chennai Drive trailer" onClose={closed} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <button className="quiet-button" onClick={close}>Close <span aria-hidden="true">×</span></button>
      <video ref={video} src={`/media/${film}.mp4`} poster={`/media/${film}.webp`} controls playsInline />
    </dialog>
  );
}
