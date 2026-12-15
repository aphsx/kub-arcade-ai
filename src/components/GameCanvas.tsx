/** Full mockup game served from /public/game.html */
export function GameCanvas() {
  return (
    <iframe
      title="Verdant Realms Frontier"
      src="/game.html"
      className="game-frame"
      allow="autoplay; fullscreen"
    />
  )
}
