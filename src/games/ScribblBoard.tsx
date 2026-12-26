import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Eraser, PaintBucket, Trash2, Undo2, Trophy, Clock, Brush } from 'lucide-react';
import { Socket } from 'socket.io-client';
import { ScribblDrawEvent, ScribblState } from '../types';
import { sound } from '../lib/sound';

const PALETTE = [
  '#000000', '#ffffff', '#ef4444', '#f97316',
  '#facc15', '#22c55e', '#14b8a6', '#06b6d4',
  '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
  '#78350f', '#94a3b8', '#fde68a', '#bbf7d0',
];

const BRUSH_SIZES = [4, 9, 16, 26];
const CANVAS_W = 800;
const CANVAS_H = 500;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function floodFillCanvas(ctx: CanvasRenderingContext2D, startX: number, startY: number, fillHex: string) {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= CANVAS_W || sy >= CANVAS_H) return;

  const img = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
  const data = img.data;
  const idx = (sy * CANVAS_W + sx) * 4;
  const targetR = data[idx];
  const targetG = data[idx + 1];
  const targetB = data[idx + 2];

  const [fillR, fillG, fillB] = hexToRgb(fillHex);
  if (
    Math.abs(targetR - fillR) < 6 &&
    Math.abs(targetG - fillG) < 6 &&
    Math.abs(targetB - fillB) < 6
  ) {
    return;
  }

  const tolerance = 32;
  const visited = new Uint8Array(CANVAS_W * CANVAS_H);
  const stack: number[] = [sx, sy];

  const matches = (pos: number) => {
    const i = pos * 4;
    return (
      Math.abs(data[i] - targetR) <= tolerance &&
      Math.abs(data[i + 1] - targetG) <= tolerance &&
      Math.abs(data[i + 2] - targetB) <= tolerance
    );
  };

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    const pos = y * CANVAS_W + x;
    if (visited[pos] || !matches(pos)) continue;

    visited[pos] = 1;
    const i = pos * 4;
    data[i] = fillR;
    data[i + 1] = fillG;
    data[i + 2] = fillB;
    data[i + 3] = 255;

    if (x > 0) stack.push(x - 1, y);
    if (x < CANVAS_W - 1) stack.push(x + 1, y);
    if (y > 0) stack.push(x, y - 1);
    if (y < CANVAS_H - 1) stack.push(x, y + 1);
  }

  ctx.putImageData(img, 0, 0);
}

interface ScribblBoardProps {
  state: ScribblState;
  currentUserId: number;
  socket: Socket | null;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const ScribblBoard: React.FC<ScribblBoardProps> = ({
  state,
  currentUserId,
  socket,
  onAction,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<'pen' | 'eraser' | 'fill'>('pen');
  const [color, setColor] = useState('#000000');
  const [brushSize, setBrushSize] = useState(9);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const currentStrokeIdRef = useRef<string>('');
  const localHistoryRef = useRef<ScribblDrawEvent[]>([]);

  const isDrawer = state.drawerUserId === currentUserId;
  const drawerPlayer = state.players.find((p) => p.userId === state.drawerUserId);
  const prevPhaseRef = useRef(state.phase);

  useEffect(() => {
    if (state.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      sound.playWinFanfare();
    } else if (state.phase === 'drawing' && prevPhaseRef.current !== 'drawing') {
      sound.playPing();
    }
    prevPhaseRef.current = state.phase;
  }, [state.phase]);

  // Countdown timer
  useEffect(() => {
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((state.phaseEndsAt - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 300);
    return () => clearInterval(id);
  }, [state.phaseEndsAt]);

  const applyDrawEvent = useCallback((ev: ScribblDrawEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (ev.type === 'clear') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      return;
    }

    if (ev.type === 'stroke') {
      ctx.strokeStyle = ev.color || '#000000';
      ctx.lineWidth = ev.size || 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ev.x0 || 0, ev.y0 || 0);
      ctx.lineTo(ev.x1 || 0, ev.y1 || 0);
      ctx.stroke();
      return;
    }

    if (ev.type === 'fill' && ev.x !== undefined && ev.y !== undefined) {
      floodFillCanvas(ctx, ev.x, ev.y, ev.color || '#000000');
    }
  }, []);

  const replayHistory = useCallback(
    (history: ScribblDrawEvent[]) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      for (const ev of history) {
        applyDrawEvent(ev);
      }
    },
    [applyDrawEvent]
  );

  // Sync full canvas when provided (new turn, reconnect, etc.)
  useEffect(() => {
    if (state.canvasHistory) {
      localHistoryRef.current = [...state.canvasHistory];
      replayHistory(state.canvasHistory);
    }
  }, [state.canvasHistory, state.round, state.drawerUserId, state.phase, replayHistory]);

  // Listen to live draw events
  useEffect(() => {
    if (!socket) return;
    const onDrawEvent = (ev: ScribblDrawEvent & { senderId?: number }) => {
      // Drawer already applied their own stroke/fill locally at 0ms latency
      if (ev.senderId === currentUserId) return;
      if (ev.type === 'clear') {
        localHistoryRef.current = [];
        replayHistory([]);
      } else if (ev.type === 'undo') {
        if (localHistoryRef.current.length > 0) {
          const lastId = localHistoryRef.current[localHistoryRef.current.length - 1].strokeId;
          localHistoryRef.current = lastId
            ? localHistoryRef.current.filter((item) => item.strokeId !== lastId)
            : localHistoryRef.current.slice(0, -1);
          replayHistory(localHistoryRef.current);
        }
      } else {
        localHistoryRef.current.push(ev);
        applyDrawEvent(ev);
      }
    };
    socket.on('scribbl_draw_event', onDrawEvent);
    return () => {
      socket.off('scribbl_draw_event', onDrawEvent);
    };
  }, [socket, currentUserId, applyDrawEvent, replayHistory]);

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const emitDrawEvent = (ev: ScribblDrawEvent) => {
    // Apply immediately on drawer's local canvas for 0ms latency
    if (ev.type === 'clear') {
      localHistoryRef.current = [];
      replayHistory([]);
    } else if (ev.type === 'undo') {
      if (localHistoryRef.current.length > 0) {
        const lastId = localHistoryRef.current[localHistoryRef.current.length - 1].strokeId;
        localHistoryRef.current = lastId
          ? localHistoryRef.current.filter((item) => item.strokeId !== lastId)
          : localHistoryRef.current.slice(0, -1);
        replayHistory(localHistoryRef.current);
      }
    } else {
      localHistoryRef.current.push(ev);
      applyDrawEvent(ev);
    }
    onAction('draw_event', { event: ev });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawer || state.phase !== 'drawing') return;
    const pt = getCanvasCoords(e);

    if (tool === 'fill') {
      emitDrawEvent({ type: 'fill', x: pt.x, y: pt.y, color, strokeId: `f-${Date.now()}` });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    currentStrokeIdRef.current = `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const drawColor = tool === 'eraser' ? '#ffffff' : color;
    emitDrawEvent({
      type: 'stroke',
      strokeId: currentStrokeIdRef.current,
      x0: pt.x,
      y0: pt.y,
      x1: pt.x + 0.1,
      y1: pt.y + 0.1,
      color: drawColor,
      size: brushSize,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !isDrawer || state.phase !== 'drawing' || !lastPointRef.current) return;
    const pt = getCanvasCoords(e);
    // Filter sub-2px micro-jitter to cut network events cleanly
    if (Math.hypot(pt.x - lastPointRef.current.x, pt.y - lastPointRef.current.y) < 2) return;
    const drawColor = tool === 'eraser' ? '#ffffff' : color;
    emitDrawEvent({
      type: 'stroke',
      strokeId: currentStrokeIdRef.current,
      x0: lastPointRef.current.x,
      y0: lastPointRef.current.y,
      x1: pt.x,
      y1: pt.y,
      color: drawColor,
      size: brushSize,
    });
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);

  return (
    <div className="flex flex-col gap-3">
      {/* Top Info Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-white/10 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="px-3 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-xs font-bold">
            Round {state.round}/{state.totalRounds}
          </div>
          {state.difficulty && (
            <div
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold uppercase border ${
                state.difficulty === 'hard'
                  ? 'bg-rose-500/15 border-rose-400/30 text-rose-300'
                  : state.difficulty === 'easy'
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
              }`}
            >
              {state.difficulty}
            </div>
          )}
          <div className="flex items-center gap-1.5 text-sm font-bold text-amber-300">
            <Clock className="w-4 h-4" />
            {secondsLeft}s
          </div>
        </div>

        <div className="text-center">
          {state.phase === 'choosing' ? (
            <div className="text-sm font-bold text-slate-200">
              {isDrawer ? 'Choose a word to draw!' : `${drawerPlayer?.displayName} is choosing a word...`}
            </div>
          ) : state.phase === 'drawing' ? (
            isDrawer || state.secretWord ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 uppercase">Word:</span>
                <span className="text-lg font-extrabold tracking-widest text-emerald-300 uppercase">
                  {state.secretWord}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-mono text-lg sm:text-xl font-bold tracking-widest text-white">
                  {state.wordMask}
                </span>
                <span className="text-xs text-cyan-300 font-semibold">({state.wordLength})</span>
              </div>
            )
          ) : (
            <div className="text-sm font-bold text-amber-300">{state.lastEvent}</div>
          )}
        </div>

        <div className="text-xs text-slate-400">
          Drawer: <span className="text-white font-semibold">{drawerPlayer?.displayName}</span>
        </div>
      </div>

      {/* Canvas + Players */}
      <div className="grid md:grid-cols-[1fr_185px] gap-3 items-start">
        <div className="space-y-2">
          <div className="relative w-full max-w-[min(100%,calc((100vh-265px)*1.6))] mx-auto rounded-3xl overflow-hidden border-2 border-white/15 bg-white shadow-2xl">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`w-full h-auto block touch-none ${
                isDrawer && state.phase === 'drawing' ? 'cursor-crosshair' : 'cursor-default'
              }`}
            />

            {/* Word Choice Overlay for Drawer */}
            {state.phase === 'choosing' && isDrawer && state.wordChoices && (
              <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 gap-4">
                <h3 className="text-xl font-bold text-white">Pick Your Secret Word</h3>
                <div className="flex flex-wrap justify-center gap-3">
                  {state.wordChoices.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onAction('choose_word', { word: w })}
                      className="px-5 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-bold text-base shadow-lg transition cursor-pointer capitalize"
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Turn End / Match Finished Overlay */}
            {(state.phase === 'turn_end' || state.phase === 'finished') && (
              <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center gap-3">
                {state.phase === 'finished' ? (
                  <>
                    <Trophy className="w-12 h-12 text-amber-400" />
                    <h3 className="text-2xl font-bold text-white">Final Leaderboard</h3>
                    <div className="w-full max-w-xs space-y-2">
                      {sortedPlayers.map((p, idx) => (
                        <div
                          key={p.userId}
                          className="flex items-center justify-between px-4 py-2 rounded-xl bg-white/10 text-sm"
                        >
                          <span className="font-semibold text-white">
                            #{idx + 1} {p.avatarEmoji} {p.displayName}
                          </span>
                          <span className="font-bold text-amber-300">{p.score} pts</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm text-slate-300">The word was</div>
                    <div className="text-3xl font-extrabold text-cyan-300 uppercase tracking-wider">
                      {state.secretWord}
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                      {state.players
                        .filter((p) => p.turnGain > 0)
                        .map((p) => (
                          <span
                            key={p.userId}
                            className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-semibold"
                          >
                            {p.displayName} +{p.turnGain}
                          </span>
                        ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Drawing Toolbar (only for drawer during drawing phase) */}
          {isDrawer && state.phase === 'drawing' && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-white/10 rounded-2xl p-2.5">
              <div className="flex flex-wrap items-center gap-1">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setColor(c);
                      if (tool === 'eraser') setTool('pen');
                    }}
                    className={`w-6 h-6 rounded-lg border transition cursor-pointer ${
                      color === c && tool !== 'eraser'
                        ? 'ring-2 ring-cyan-400 scale-110 border-white'
                        : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {BRUSH_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setBrushSize(sz)}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${
                      brushSize === sz ? 'bg-cyan-500/30 ring-1 ring-cyan-400' : 'bg-slate-800 hover:bg-slate-700'
                    }`}
                  >
                    <span
                      className="rounded-full bg-white"
                      style={{ width: Math.min(sz, 20), height: Math.min(sz, 20) }}
                    />
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTool('pen')}
                  className={`p-2 rounded-xl cursor-pointer ${
                    tool === 'pen' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                  title="Pen"
                >
                  <Brush className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setTool('fill')}
                  className={`p-2 rounded-xl cursor-pointer ${
                    tool === 'fill' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                  title="Fill Bucket"
                >
                  <PaintBucket className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`p-2 rounded-xl cursor-pointer ${
                    tool === 'eraser' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                  title="Eraser"
                >
                  <Eraser className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => emitDrawEvent({ type: 'undo' })}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  title="Undo"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => emitDrawEvent({ type: 'clear' })}
                  className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 cursor-pointer"
                  title="Clear Canvas"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Scoreboard */}
        <div className="space-y-2">
          {sortedPlayers.map((p, idx) => (
            <div
              key={p.userId}
              className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 ${
                p.hasGuessed
                  ? 'bg-emerald-500/15 border-emerald-500/40'
                  : p.userId === state.drawerUserId
                    ? 'bg-cyan-500/15 border-cyan-400/40'
                    : 'bg-slate-900/70 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-slate-400 w-4">#{idx + 1}</span>
                <span className="text-base">{p.avatarEmoji}</span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{p.displayName}</div>
                  <div className="text-[11px] text-slate-400">
                    {p.userId === state.drawerUserId ? '🎨 Drawing' : p.hasGuessed ? '✅ Guessed' : '💭 Guessing'}
                  </div>
                </div>
              </div>
              <div className="text-xs font-extrabold text-amber-300">{p.score}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
