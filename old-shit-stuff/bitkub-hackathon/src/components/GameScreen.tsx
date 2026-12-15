"use client";
import { useEffect, useReducer, useRef, useState } from "react";
import { Game } from "@/game/sim";
import { View } from "@/game/view";
import { BUILDINGS, BUILD_MENU, BARRACKS_UPGRADE, CLASSES, CLASS_LIST, STOCKS, WAVES, type Stock } from "@/game/config";

const ICON: Record<string, string> = { gold: "🪙", wood: "🪵", stone: "🪨", iron: "⛓️", oil: "🛢️", workers: "👷", food: "🌾", energy: "⚡" };
const costText = (c: Partial<Record<Stock, number>>) =>
  STOCKS.filter((s) => c[s]).map((s) => `${ICON[s]}${c[s]}`).join(" ") || "free";
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

export default function GameScreen() {
  const host = useRef<HTMLDivElement>(null);
  const [v, setView] = useState<View | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!host.current) return;
    const view = new View(host.current, new Game(), refresh);
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __game: view.game, __view: view }); // dev-only console handle
    setView(view);
    const iv = setInterval(refresh, 250);
    return () => { clearInterval(iv); view.dispose(); };
  }, [run]);

  const g = v?.game;
  const caps = g?.caps();
  const wave = g?.nextWaveInfo();
  const sb = g && v?.state.selectedBuilding ? g.buildings.get(v.state.selectedBuilding) : undefined;

  return (
    <div className="game">
      <div ref={host} className="viewport" />
      {g && v && caps && (
        <>
          <div className="topbar">
            {STOCKS.map((s) => <span key={s} title={s}>{ICON[s]} {Math.floor(g.stock[s])}</span>)}
            {(["workers", "food", "energy"] as const).map((c) => {
              const free = caps.give[c] - caps.use[c];
              return <span key={c} title={c} className={free < 0 ? "bad" : ""}>{ICON[c]} {free}/{caps.give[c]}</span>;
            })}
          </div>

          <div className="phase">
            {g.phase === "build" && <>Build Phase · horde in <b>{mmss(wave!.inS)}</b> from the <b>{wave!.edge}</b></>}
            {g.phase === "horde" && (wave
              ? <>{wave.final ? "FINAL SWARM" : `Wave ${wave.i + 1}/${WAVES.length}`} in <b>{mmss(wave.inS)}</b> from the <b>{wave.edge}</b></>
              : <>Survive the final Swarm!</>)}
            <span className="kills">☠ {g.kills}</span>
          </div>

          <div className="speed">
            {[1, 2, 3].map((s) => (
              <button key={s} className={v.state.speed === s && !v.state.paused ? "on" : ""} onClick={() => v.setSpeed(s)}>{s}×</button>
            ))}
            <button className={v.state.paused ? "on" : ""} onClick={() => v.togglePause()}>❚❚</button>
            <button onClick={() => v.focusCommand()} title="Back to Command Center">⌂</button>
          </div>

          <div className="log">{g.log.map((l, i) => <div key={i}>{l.msg}</div>)}</div>
          {v.state.toast && <div className="toast">{v.state.toast}</div>}

          {sb && (
            <div className="panel">
              <b>{BUILDINGS[sb.kind].name}</b> <small>{Math.ceil(sb.hp)}/{sb.maxHp}</small>
              <div className="desc">{BUILDINGS[sb.kind].desc}</div>
              {sb.kind === "barracks" && (
                <>
                  <div className="row">
                    {CLASS_LIST.map((c) => {
                      const err = g.trainError(sb, c);
                      return (
                        <button key={c} className={err ? "dim" : ""} title={err ?? ""} onClick={() => { const e = g.trainError(sb, c); if (e) v.toast(e); else g.train(sb, c); refresh(); }}>
                          {CLASSES[c].name}<small>{costText(CLASSES[c].cost)}</small>
                        </button>
                      );
                    })}
                  </div>
                  <div className="desc">Queue: {sb.queue.map((c) => CLASSES[c].name).join(", ") || "empty"}</div>
                  {!sb.upgraded && <button onClick={() => { g.upgrade(sb); refresh(); }}>Upgrade (Sniper, Flamer) <small>{costText(BARRACKS_UPGRADE)}</small></button>}
                </>
              )}
              {sb.kind !== "command" && <button className="danger" onClick={() => { g.demolish(sb); v.deselectBuilding(); }}>Demolish</button>}
            </div>
          )}

          <div className="bottom">
            <div className="units">
              <button onClick={() => v.selectAll()}>Select all soldiers ({g.units.length})</button>
              {v.state.selected.length > 0 && <span>{v.state.selected.length} selected · tap ground to move</span>}
            </div>
            <div className="buildbar">
              {BUILD_MENU.map((k) => {
                const d = BUILDINGS[k];
                return (
                  <button key={k} className={`${v.state.buildKind === k ? "on" : ""} ${g.canAfford(d.cost) ? "" : "dim"}`} title={d.desc}
                    onClick={() => v.setBuild(v.state.buildKind === k ? null : k)}>
                    {d.name}<small>{costText(d.cost)}</small>
                  </button>
                );
              })}
            </div>
          </div>

          {(g.phase === "victory" || g.phase === "defeat") && (
            <div className="end">
              <h1>{g.phase === "victory" ? "Victory" : "Defeat"}</h1>
              <p>Waves survived: {g.wavesCleared}/{WAVES.length} · Zombies killed: {g.kills} · Time: {mmss(g.t)}</p>
              <button onClick={() => setRun((r) => r + 1)}>Play again</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
