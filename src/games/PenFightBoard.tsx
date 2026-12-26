import React, { useEffect, useRef, useState } from 'react';
import { Trophy, Clock, Bot, Crosshair } from 'lucide-react';
import { PenFightState } from '../types';
import { sound } from '../lib/sound';

interface PenVisual {
  userId: number;
  x: number;
  y: number;
  angle: number;
  alive: boolean;
}

interface PenFightBoardProps {
  state: PenFightState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const PenFightBoard: React.FC<PenFightBoardProps> = ({
  state,
  currentUserId,
  onAction,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [visualPens, setVisualPens] = useState<PenVisual[]>(() =>
    state.players.map((p) => ({
      userId: p.userId,
      x: p.x,
      y: p.y,
      angle: p.angle,
      alive: p.alive,
    }))
  );
  const [isAnimating, setIsAnimating] = useState(false);
  const [dragAim, setDragAim] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);

  const prevShotSeqRef = useRef<number>(state.lastShot?.seq || 0);
  const prevPhaseRef = useRef<string>(state.phase);

  // Sync resting positions when no new shot replay is running (including Play Again resets)
  useEffect(() => {
    const seq = state.lastShot?.seq || 0;
    const frames = state.lastShot?.frames;

    if (seq === 0 || seq <= prevShotSeqRef.current || !frames || frames.length === 0) {
      prevShotSeqRef.current = seq;
      setIsAnimating(false);
      if (seq === 0) setDragAim(null);
      setVisualPens(
        state.players.map((p) => ({
          userId: p.userId,
          x: p.x,
          y: p.y,
          angle: p.angle,
          alive: p.alive,
        }))
      );
      return;
    }

    prevShotSeqRef.current = seq;

    sound.playPenFlick();
    if (state.lastShot?.knockedOff && state.lastShot.knockedOff.length > 0) {
      setTimeout(() => sound.playKnockOff(), 220);
    }

    setIsAnimating(true);
    let frameIdx = 0;
    let rafId = 0;
    let lastTick = performance.now();

    const stepReplay = (now: number) => {
      if (now - lastTick >= 24) {
        lastTick = now;
        setVisualPens(frames[frameIdx]);
        frameIdx += 1;
      }
      if (frameIdx < frames.length) {
        rafId = requestAnimationFrame(stepReplay);
      } else {
        setVisualPens(
          state.players.map((p) => ({
            userId: p.userId,
            x: p.x,
            y: p.y,
            angle: p.angle,
            alive: p.alive,
          }))
        );
        setIsAnimating(false);
      }
    };

    rafId = requestAnimationFrame(stepReplay);
    return () => cancelAnimationFrame(rafId);
  }, [state.lastShot, state.players]);

  useEffect(() => {
    if (state.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      sound.playWinFanfare();
    }
    prevPhaseRef.current = state.phase;
  }, [state.phase]);

  useEffect(() => {
    if (!state.turnEndsAt || state.phase === 'finished') {
      setTurnSecLeft(null);
      return;
    }
    const update = () => {
      setTurnSecLeft(Math.max(0, Math.ceil((state.turnEndsAt! - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 300);
    return () => clearInterval(id);
  }, [state.turnEndsAt, state.phase]);

  const isMyTurn = state.turnUserId === currentUserId && state.phase === 'aim' && !isAnimating;
  const activePlayer = state.players.find((p) => p.userId === state.turnUserId);
  const winner = state.players.find((p) => p.userId === state.winnerId);
  const myVisualPen = visualPens.find((p) => p.userId === currentUserId);

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current!;
    const rect = svg.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * state.deskWidth,
      y: ((e.clientY - rect.top) / rect.height) * state.deskHeight,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isMyTurn || !myVisualPen?.alive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getSvgCoords(e);
    setDragAim({ startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragAim) return;
    const pt = getSvgCoords(e);
    setDragAim((prev) => (prev ? { ...prev, currX: pt.x, currY: pt.y } : null));
  };

  const handlePointerUp = () => {
    if (!dragAim) return;
    const dx = dragAim.startX - dragAim.currX;
    const dy = dragAim.startY - dragAim.currY;
    const pullDist = Math.hypot(dx, dy);
    setDragAim(null);

    if (pullDist < 12) return; // Ignore tiny accidental taps
    const angle = Math.atan2(dy, dx);
    const power = Math.min(1, pullDist / 160);
    onAction('flick', { angle, power });
  };

  // Compute slingshot vector for live preview
  let aimPreview: { angle: number; power: number } | null = null;
  if (dragAim) {
    const dx = dragAim.startX - dragAim.currX;
    const dy = dragAim.startY - dragAim.currY;
    const dist = Math.hypot(dx, dy);
    if (dist >= 12) {
      aimPreview = {
        angle: Math.atan2(dy, dx),
        power: Math.min(1, dist / 160),
      };
    }
  }

  return (
    <div className="flex flex-col gap-2.5 w-full max-w-[820px] mx-auto">
      {/* Players Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {state.players.map((p) => {
          const active = p.userId === state.turnUserId && state.phase !== 'finished';
          return (
            <div
              key={p.userId}
              className={`p-2 rounded-2xl border flex items-center justify-between gap-2 transition ${
                !p.alive
                  ? 'bg-slate-950/60 border-rose-500/20 opacity-45'
                  : active
                    ? 'bg-slate-800/95 border-emerald-400 shadow-lg'
                    : 'bg-slate-900/75 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-sm shrink-0"
                  style={{ backgroundColor: p.penColor }}
                >
                  {p.avatarEmoji}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                    {p.displayName}
                    {p.isBot && <Bot className="w-3 h-3 text-cyan-300 shrink-0" />}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {p.alive ? p.penName : 'Out (Fell off)'}
                  </div>
                </div>
              </div>
              {state.winnerId === p.userId && <Trophy className="w-4 h-4 text-amber-400 shrink-0" />}
            </div>
          );
        })}
      </div>

      {/* Status Banner */}
      <div className="bg-slate-900/85 border border-white/10 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Crosshair className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-bold text-white truncate">
            {state.phase === 'finished'
              ? `🏆 ${winner?.displayName} Wins Pen Fight!`
              : isMyTurn
                ? 'Your Turn — Drag back anywhere on the desk & release to flick!'
                : `${activePlayer?.displayName}: ${state.lastEvent}`}
          </span>
        </div>
        {turnSecLeft !== null && state.phase !== 'finished' && (
          <span
            className={`px-2 py-0.5 rounded-lg font-extrabold flex items-center gap-1 shrink-0 ${
              turnSecLeft <= 5 ? 'bg-rose-500/20 text-rose-200' : 'bg-slate-800 text-cyan-300'
            }`}
          >
            <Clock className="w-3 h-3" />
            {turnSecLeft}s
          </span>
        )}
      </div>

      {/* Wooden School Desk SVG */}
      <div className="w-full max-w-[min(100%,calc((100vh-235px)*1.6),780px)] mx-auto rounded-3xl p-2 bg-slate-950 border border-white/15 shadow-2xl">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${state.deskWidth} ${state.deskHeight}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`w-full h-auto rounded-2xl select-none touch-none ${
            isMyTurn ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
          }`}
        >
          <defs>
            <linearGradient id="woodDesk" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#8c5a2b" />
              <stop offset="50%" stopColor="#74471e" />
              <stop offset="100%" stopColor="#5b3515" />
            </linearGradient>
            <filter id="penShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#000000" floodOpacity="0.45" />
            </filter>
          </defs>

          {/* Drop-off Pit Background */}
          <rect x={0} y={0} width={state.deskWidth} height={state.deskHeight} fill="#090d16" />

          {/* Wooden Desk Surface */}
          <rect
            x={state.deskMargin}
            y={state.deskMargin}
            width={state.deskWidth - state.deskMargin * 2}
            height={state.deskHeight - state.deskMargin * 2}
            rx={18}
            fill="url(#woodDesk)"
            stroke="#d97706"
            strokeOpacity={0.45}
            strokeWidth={3}
          />

          {/* Subtle Wood Grain Lines */}
          {[110, 195, 285, 375].map((yPos) => (
            <line
              key={yPos}
              x1={state.deskMargin + 12}
              y1={yPos}
              x2={state.deskWidth - state.deskMargin - 12}
              y2={yPos}
              stroke="#3b200a"
              strokeOpacity={0.25}
              strokeWidth={2}
            />
          ))}

          {/* Slingshot Pull-Back Arrow (rendered behind the pen) */}
          {isMyTurn && myVisualPen?.alive && aimPreview && (() => {
            const pullAngle = aimPreview.angle + Math.PI;
            const pullLen = 36 + aimPreview.power * 130;
            const pullX = myVisualPen.x + Math.cos(pullAngle) * pullLen;
            const pullY = myVisualPen.y + Math.sin(pullAngle) * pullLen;
            const fwdLen = 50 + aimPreview.power * 120;
            const fwdX = myVisualPen.x + Math.cos(aimPreview.angle) * fwdLen;
            const fwdY = myVisualPen.y + Math.sin(aimPreview.angle) * fwdLen;
            const deg = (pullAngle * 180) / Math.PI;

            return (
              <g>
                {/* Subtle forward sight line */}
                <line
                  x1={myVisualPen.x}
                  y1={myVisualPen.y}
                  x2={fwdX}
                  y2={fwdY}
                  stroke="#ffffff"
                  strokeOpacity={0.35}
                  strokeWidth={2.5}
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                />
                <circle cx={fwdX} cy={fwdY} r={4.5} fill="#ffffff" fillOpacity={0.5} />

                {/* Main pull-back dragging arrow behind the pen */}
                <line
                  x1={myVisualPen.x}
                  y1={myVisualPen.y}
                  x2={pullX}
                  y2={pullY}
                  stroke="#fde047"
                  strokeWidth={5.5}
                  strokeLinecap="round"
                />
                <g transform={`translate(${pullX}, ${pullY}) rotate(${deg})`}>
                  <polygon points="14,0 -8,-10 -4,0 -8,10" fill="#fde047" />
                  <circle cx={0} cy={0} r={11} fill="#fde047" fillOpacity={0.22} stroke="#fde047" strokeWidth={2} />
                </g>
                <text
                  x={pullX}
                  y={pullY - 18}
                  textAnchor="middle"
                  fontSize="15"
                  fontWeight="bold"
                  fill="#fef08a"
                >
                  {Math.round(aimPreview.power * 100)}%
                </text>
              </g>
            );
          })()}

          {/* Render Pens */}
          {visualPens.map((vp) => {
            if (!vp.alive) return null;
            const meta = state.players.find((p) => p.userId === vp.userId);
            if (!meta) return null;
            const deg = (vp.angle * 180) / Math.PI;
            const active = vp.userId === state.turnUserId && state.phase === 'aim';

            return (
              <g
                key={vp.userId}
                transform={`translate(${vp.x}, ${vp.y}) rotate(${deg})`}
                filter="url(#penShadow)"
              >
                {active && (
                  <rect
                    x={-60}
                    y={-16}
                    width={120}
                    height={32}
                    rx={16}
                    fill="none"
                    stroke="#fde047"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                  />
                )}
                {/* Pen Body */}
                <rect
                  x={-52}
                  y={-9}
                  width={84}
                  height={18}
                  rx={6}
                  fill={meta.penColor}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                {/* Pen Cap */}
                <rect
                  x={-54}
                  y={-10}
                  width={26}
                  height={20}
                  rx={5}
                  fill={meta.capColor}
                  stroke="#ffffff"
                  strokeWidth={1.2}
                />
                {/* Pocket Clip */}
                <rect x={-48} y={-13} width={22} height={4} rx={2} fill="#e2e8f0" />
                {/* Grip Band */}
                <rect x={16} y={-9} width={16} height={18} fill="#0f172a" fillOpacity={0.35} />
                {/* Metallic Tip Cone */}
                <polygon points="32,-8 54,0 32,8" fill="#cbd5e1" stroke="#475569" strokeWidth={1} />
                <circle cx={54} cy={0} r={2.2} fill="#0f172a" />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="text-center text-[11px] text-slate-400">
        Knock rival pens off the wooden desk! Last pen on the desk wins.
      </div>
    </div>
  );
};
