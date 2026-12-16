import type { ClassId } from '@/game/types'

export interface RemotePlayerSnapshot {
  walletAddress: string
  name: string
  classId: ClassId
  x: number
  y: number
  z: number
  rotY: number
  anim: string
  plusGlow?: number
}

/**
 * Future-proof multiplayer presence boundary for Sunhaven Social Hub & Co-op Rifts.
 *
 * TODO(FUTURE-WS): Implement WebSocketNetworkAdapter (PartyKit / Colyseus / dedicated Node WS)
 * once NEXT_PUBLIC_WS_URL is configured.
 */
export interface INetworkPresenceAdapter {
  readonly mode: 'solo' | 'websocket'
  connect(walletAddress: string, zoneId: number): void
  disconnect(): void
  broadcastPosition(x: number, y: number, z: number, rotY: number, anim: string): void
  onRemotePlayersUpdate(cb: (players: RemotePlayerSnapshot[]) => void): () => void
}

export class SoloOfflineNetworkAdapter implements INetworkPresenceAdapter {
  public readonly mode = 'solo' as const

  public connect(_walletAddress: string, _zoneId: number): void {
    // No-op in Zero-Infra Vercel solo mode
  }

  public disconnect(): void {
    // No-op
  }

  public broadcastPosition(_x: number, _y: number, _z: number, _rotY: number, _anim: string): void {
    // No-op
  }

  public onRemotePlayersUpdate(_cb: (players: RemotePlayerSnapshot[]) => void): () => void {
    return () => {}
  }
}
