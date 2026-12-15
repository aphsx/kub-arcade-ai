/** Full mockup game served from /public/game.html */
export function GameCanvas() {
  return (
    <iframe
      title="KUB Arcade AI"
      src="/game.html"
      className="game-frame"
      allow="autoplay; fullscreen"
    />
  )
}
