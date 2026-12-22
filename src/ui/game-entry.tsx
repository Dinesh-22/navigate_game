"use client";

import dynamic from "next/dynamic";

const Game = dynamic(() => import("./game"), {
  ssr: false,
  loading: () => (
    <main className="game startup">
      <div className="wordmark"><span aria-hidden="true" className="brand-mark" /> CHENNAI DRIVE</div>
      <p role="status">Loading game…</p>
    </main>
  ),
});

export function GameEntry() {
  return <Game />;
}
