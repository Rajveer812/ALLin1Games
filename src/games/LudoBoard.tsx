import React, { useEffect, useRef, useState } from 'react';
import { Dices, Trophy, Star, Clock, Bot } from 'lucide-react';
import { LudoPlayerState, LudoState } from '../types';
import { sound } from '../lib/sound';

const MAIN_TRACK_COORDS: Array<[number, number]> = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const START_OFFSETS: Record<string, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

const HOME_COLS: Record<string, Array<[number, number]>> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

const YARD_SLOTS: Record<string, Array<[number, number]>> = {
  red: [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
  green: [[1.5, 10.5], [1.5, 12.5], [3.5, 10.5], [3.5, 12.5]],
  yellow: [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
  blue: [[10.5, 1.5], [10.5, 3.5], [12.5, 1.5], [12.5, 3.5]],
};

const FINISH_CENTER: Record<string, [number, number]> = {
  red: [7, 6.22],
  green: [6.22, 7],
  yellow: [7, 7.78],
  blue: [7.78, 7],
};

const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const COLOR_HEX: Record<
  string,
  { fill: string; light: string; stroke: string; text: string; bgTint: string; border: string }
> = {
  red: {
    fill: '#ef4444',
    light: '#fca5a5',
    stroke: '#991b1b',
    text: 'text-rose-400',
    bgTint: 'bg-rose-500/15',
    border: 'border-rose-500/50',
  },
  green: {
    fill: '#22c55e',
    light: '#86efac',
    stroke: '#166534',
    text: 'text-emerald-400',
    bgTint: 'bg-emerald-500/15',
    border: 'border-emerald-500/50',
  },
  yellow: {
    fill: '#eab308',
    light: '#fde047',
    stroke: '#854d0e',
    text: 'text-amber-300',
    bgTint: 'bg-amber-500/15',
    border: 'border-amber-400/50',
  },
  blue: {
    fill: '#3b82f6',
    light: '#93c5fd',
    stroke: '#1e40af',
    text: 'text-sky-400',
    bgTint: 'bg-sky-500/15',
    border: 'border-sky-500/50',
  },
};

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function getTokenBoardPos(color: string, tokenIndex: number, progress: number): [number, number] {
  if (progress === -1) return YARD_SLOTS[color][tokenIndex];
  if (progress >= 0 && progress <= 50) {
    const trackIdx = (START_OFFSETS[color] + progress) % 52;
    return MAIN_TRACK_COORDS[trackIdx];
  }
  if (progress >= 51 && progress <= 55) {
    return HOME_COLS[color][progress - 51];
  }
  return FINISH_CENTER[color];
}

const LudoKingDice: React.FC<{
  value: number | null;
  accentColor: string;
  rollingKey: number;
  canClickToRoll: boolean;
  isActiveTurn: boolean;
  onRoll: () => void;
}> = ({ value, accentColor, rollingKey, canClickToRoll, isActiveTurn, onRoll }) => {
  const [animFace, setAnimFace] = useState<number | null>(value);
  const lastSeqRef = useRef<number>(rollingKey);

  useEffect(() => {
    if (rollingKey > 0 && rollingKey !== lastSeqRef.current) {
      lastSeqRef.current = rollingKey;
      // Brief visual tumble cycle before settling on exact server roll
      const seqFaces = [((value || 1) % 6) + 1, (((value || 1) + 2) % 6) + 1];
      setAnimFace(seqFaces[0]);
      const t1 = setTimeout(() => setAnimFace(seqFaces[1]), 90);
      const t2 = setTimeout(() => setAnimFace(value), 200);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
    setAnimFace(value);
  }, [rollingKey, value]);

  const pips = animFace ? PIP_POSITIONS[animFace] || [] : [];

  return (
    <button
      type="button"
      disabled={!canClickToRoll}
      onClick={onRoll}
      title={canClickToRoll ? 'Tap dice to roll!' : undefined}
      className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shrink-0 transition-all ${
        canClickToRoll
          ? 'bg-gradient-to-br from-white to-slate-100 shadow-xl ring-2 ring-amber-300 cursor-pointer hover:scale-105 animate-bounce'
          : isActiveTurn
            ? 'bg-gradient-to-br from-white to-slate-200 shadow-lg ring-2 ring-white/80 cursor-default'
            : 'bg-slate-800/80 border border-white/15 opacity-55 cursor-default'
      }`}
      style={
        isActiveTurn || canClickToRoll
          ? { boxShadow: `0 0 18px ${accentColor}66` }
          : undefined
      }
    >
      <div
        key={rollingKey}
        className={`w-full h-full flex items-center justify-center ${
          rollingKey > 0 ? 'animate-dice-tumble' : ''
        }`}
      >
        {animFace ? (
          <svg viewBox="0 0 100 100" className="w-full h-full p-1.5">
            {pips.map(([cx, cy], i) => (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={10.5}
                fill={animFace === 6 ? '#dc2626' : '#0f172a'}
              />
            ))}
          </svg>
        ) : (
          <Dices
            className={`w-6 h-6 ${canClickToRoll ? 'text-slate-900' : 'text-slate-400'}`}
          />
        )}
      </div>
    </button>
  );
};

interface LudoBoardProps {
  state: LudoState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const LudoBoard: React.FC<LudoBoardProps> = ({ state, currentUserId, onAction }) => {
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const [captureShake, setCaptureShake] = useState(false);
  const [hopOverride, setHopOverride] = useState<{
    userId: number;
    tokenIndex: number;
    progress: number;
  } | null>(null);

  const prevRollSeqRef = useRef<number>(state.lastRoll?.seq || 0);
  const prevMoveSeqRef = useRef<number>(state.lastMove?.seq || 0);
  const prevPhaseRef = useRef<string>(state.phase);

  useEffect(() => {
    const seq = state.lastRoll?.seq || 0;
    if (seq > prevRollSeqRef.current) {
      sound.playDiceRoll();
    }
    prevRollSeqRef.current = seq;
  }, [state.lastRoll?.seq]);

  // Step-by-step square hop animation + capture shake when a token moves
  useEffect(() => {
    const move = state.lastMove;
    const mSeq = move?.seq || 0;
    if (mSeq <= prevMoveSeqRef.current) {
      prevMoveSeqRef.current = mSeq;
      return;
    }
    prevMoveSeqRef.current = mSeq;
    sound.playMove();

    if (move?.captured) {
      sound.playKnockOff();
      setCaptureShake(true);
      setTimeout(() => setCaptureShake(false), 380);
    }

    if (move && move.from >= 0 && move.to > move.from && move.to - move.from <= 6) {
      const timers: Array<ReturnType<typeof setTimeout>> = [];
      for (let stepProg = move.from + 1; stepProg < move.to; stepProg++) {
        const delay = (stepProg - move.from - 1) * 75;
        timers.push(
          setTimeout(() => {
            setHopOverride({
              userId: move.userId,
              tokenIndex: move.tokenIndex,
              progress: stepProg,
            });
          }, delay)
        );
      }
      const totalDelay = (move.to - move.from - 1) * 75;
      timers.push(setTimeout(() => setHopOverride(null), totalDelay));
      return () => timers.forEach(clearTimeout);
    }
    setHopOverride(null);
  }, [state.lastMove]);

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

  const isMyTurn = state.turnUserId === currentUserId;
  const activePlayer = state.players.find((p) => p.userId === state.turnUserId);
  const winner = state.players.find((p) => p.userId === state.winnerId);

  const byColor = (c: 'red' | 'green' | 'blue' | 'yellow'): LudoPlayerState | null =>
    state.players.find((p) => p.color === c) || null;

  const topLeftPlayer = byColor('red');
  const topRightPlayer = byColor('green');
  const bottomLeftPlayer = byColor('blue');
  const bottomRightPlayer = byColor('yellow');

  const renderCornerDock = (p: LudoPlayerState | null, align: 'left' | 'right') => {
    if (!p) {
      return <div className="hidden sm:block" />;
    }
    const active = p.userId === state.turnUserId && state.phase !== 'finished';
    const isMe = p.userId === currentUserId;
    const canClickDice = active && isMe && state.phase === 'roll';
    const style = COLOR_HEX[p.color];

    // Show dice face if it's this player's turn OR this player made the most recent roll
    const isLastRoller = state.lastRoll?.userId === p.userId;
    const diceVal = active
      ? state.diceValue ?? (isLastRoller ? state.lastRoll?.value ?? null : null)
      : isLastRoller
        ? state.lastRoll?.value ?? null
        : null;
    const rollKey = isLastRoller ? state.lastRoll?.seq || 0 : 0;

    return (
      <div
        className={`rounded-2xl border p-2 sm:p-2.5 flex items-center justify-between gap-2 transition-all duration-200 ${
          align === 'right' ? 'flex-row-reverse text-right' : ''
        } ${
          active
            ? `${style.bgTint} ${style.border} shadow-lg ring-1 ring-white/25`
            : 'bg-slate-900/75 border-white/10 opacity-85'
        }`}
      >
        <div
          className={`flex items-center gap-2 min-w-0 flex-1 ${
            align === 'right' ? 'flex-row-reverse' : ''
          }`}
        >
          <div
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-base shrink-0 shadow"
            style={{ backgroundColor: style.fill }}
          >
            {p.avatarEmoji}
          </div>
          <div className="min-w-0">
            <div
              className={`text-xs font-bold text-white truncate flex items-center gap-1 ${
                align === 'right' ? 'justify-end' : ''
              }`}
            >
              <span className="truncate">{p.displayName}</span>
              {isMe && <span className="text-[9px] text-cyan-300">(You)</span>}
              {p.isBot && <Bot className="w-3 h-3 text-cyan-300 shrink-0" />}
            </div>
            <div
              className={`flex items-center gap-1 mt-1 ${
                align === 'right' ? 'justify-end' : ''
              }`}
            >
              {p.tokens.map((t, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 w-2.5 sm:w-3 rounded-full ${
                    t === 56 ? 'bg-emerald-400' : t >= 0 ? 'bg-white/80' : 'bg-white/20'
                  }`}
                />
              ))}
              {state.winnerId === p.userId && (
                <Trophy className="w-3.5 h-3.5 text-amber-400 ml-0.5" />
              )}
              {active && turnSecLeft !== null && (
                <span
                  className={`ml-1 text-[10px] font-extrabold ${
                    turnSecLeft <= 5 ? 'text-rose-300 animate-pulse' : 'text-cyan-300'
                  }`}
                >
                  {turnSecLeft}s
                </span>
              )}
            </div>
          </div>
        </div>

        <LudoKingDice
          value={diceVal}
          accentColor={style.fill}
          rollingKey={rollKey}
          canClickToRoll={canClickDice}
          isActiveTurn={active}
          onRoll={() => canClickDice && onAction('roll_dice')}
        />
      </div>
    );
  };

  // Build cell color lookup for track cells
  const coloredCells = new Map<string, string>();
  coloredCells.set('6,1', COLOR_HEX.red.fill);
  coloredCells.set('1,8', COLOR_HEX.green.fill);
  coloredCells.set('8,13', COLOR_HEX.yellow.fill);
  coloredCells.set('13,6', COLOR_HEX.blue.fill);
  for (const [color, coords] of Object.entries(HOME_COLS)) {
    for (const [r, c] of coords) {
      coloredCells.set(`${r},${c}`, COLOR_HEX[color].fill);
    }
  }

  // Group tokens occupying the same board position for neat stacking offsets
  const coordGroups = new Map<
    string,
    Array<{ userId: number; color: string; tokenIndex: number; progress: number }>
  >();
  for (const player of state.players) {
    player.tokens.forEach((prog, tokenIndex) => {
      const effectiveProg =
        hopOverride &&
        hopOverride.userId === player.userId &&
        hopOverride.tokenIndex === tokenIndex
          ? hopOverride.progress
          : prog;
      const [r, c] = getTokenBoardPos(player.color, tokenIndex, effectiveProg);
      const key = `${r.toFixed(2)},${c.toFixed(2)}`;
      if (!coordGroups.has(key)) coordGroups.set(key, []);
      coordGroups.get(key)!.push({
        userId: player.userId,
        color: player.color,
        tokenIndex,
        progress: effectiveProg,
      });
    });
  }

  const renderedTokens: Array<{
    key: string;
    userId: number;
    color: string;
    tokenIndex: number;
    cx: number;
    cy: number;
    scale: number;
    isLegal: boolean;
  }> = [];

  for (const [coordKey, group] of coordGroups.entries()) {
    const [baseR, baseC] = coordKey.split(',').map(Number);
    group.forEach((tok, idxInCell) => {
      const count = group.length;
      const angle = (idxInCell / count) * Math.PI * 2;
      const spread = count > 1 ? 18 : 0;
      const cx = baseC * 100 + 50 + Math.cos(angle) * spread;
      const cy = baseR * 100 + 50 + Math.sin(angle) * spread;
      const scale = count > 1 ? 0.78 : 1;
      const isLegal =
        isMyTurn &&
        state.phase === 'move' &&
        tok.userId === currentUserId &&
        state.legalTokenIndices.includes(tok.tokenIndex);

      renderedTokens.push({
        key: `${tok.color}-${tok.tokenIndex}`,
        userId: tok.userId,
        color: tok.color,
        tokenIndex: tok.tokenIndex,
        cx,
        cy,
        scale,
        isLegal,
      });
    });
  }

  renderedTokens.sort((a, b) =>
    a.isLegal === b.isLegal ? a.key.localeCompare(b.key) : a.isLegal ? 1 : -1
  );

  return (
    <div className="flex flex-col gap-2 w-full max-w-[960px] mx-auto">
      {/* Live Status Banner */}
      <div className="bg-slate-900/85 border border-white/10 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0 flex items-center gap-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: activePlayer ? COLOR_HEX[activePlayer.color].fill : '#94a3b8',
            }}
          />
          <span className="font-bold text-white truncate">
            {state.phase === 'finished'
              ? `🏆 ${winner?.displayName} Wins Ludo!`
              : state.lastEvent}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {state.phase === 'roll' && isMyTurn && (
            <button
              type="button"
              onClick={() => onAction('roll_dice')}
              className="hidden md:inline-flex px-3 py-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs items-center gap-1.5 shadow cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5" />
              Roll Dice
            </button>
          )}
          {turnSecLeft !== null && state.phase !== 'finished' && (
            <span
              className={`px-2 py-0.5 rounded-lg font-extrabold flex items-center gap-1 ${
                turnSecLeft <= 5 ? 'bg-rose-500/20 text-rose-200' : 'bg-slate-800 text-cyan-300'
              }`}
            >
              <Clock className="w-3 h-3" />
              {turnSecLeft}s
            </span>
          )}
        </div>
      </div>

      {/* Mobile Top Corner Players (Red = Top-Left, Green = Top-Right) */}
      <div className="grid grid-cols-2 gap-2 md:hidden">
        {renderCornerDock(topLeftPlayer, 'left')}
        {renderCornerDock(topRightPlayer, 'right')}
      </div>

      {/* Desktop 3-Column Ludo King Arena / Mobile Center Board */}
      <div className="grid md:grid-cols-[175px_1fr_175px] xl:grid-cols-[195px_1fr_195px] items-stretch gap-2.5">
        {/* Desktop Left Corner Docks (Red top-left, Blue bottom-left) */}
        <div className="hidden md:flex flex-col justify-between py-1 gap-2">
          <div>{renderCornerDock(topLeftPlayer, 'left')}</div>
          <div>{renderCornerDock(bottomLeftPlayer, 'left')}</div>
        </div>

        {/* 15x15 SVG Ludo Board — Classic Ludo King Wooden Frame & Viewport-fitted */}
        <div
          className={`w-full max-w-[min(100%,calc(100vh-205px),510px)] mx-auto bg-gradient-to-br from-amber-800 via-amber-900 to-amber-950 p-2 sm:p-2.5 rounded-3xl border-2 border-amber-500/40 shadow-2xl ${
            captureShake ? 'animate-board-shake' : ''
          }`}
        >
        <svg
          viewBox="0 0 1500 1500"
          className="w-full h-auto rounded-2xl overflow-hidden bg-white select-none ring-2 ring-amber-950/60"
        >
          <defs>
            <filter id="tokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="7" stdDeviation="5" floodColor="#000000" floodOpacity="0.4" />
            </filter>
            <filter id="yardInnerShadow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#000000" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* Base track cells */}
          {Array.from({ length: 15 }).map((_, r) =>
            Array.from({ length: 15 }).map((__, c) => {
              const inYard =
                (r < 6 && c < 6) ||
                (r < 6 && c > 8) ||
                (r > 8 && c < 6) ||
                (r > 8 && c > 8);
              const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
              if (inYard || inCenter) return null;

              const customFill = coloredCells.get(`${r},${c}`);
              const trackIdx = MAIN_TRACK_COORDS.findIndex(([tr, tc]) => tr === r && tc === c);
              const isSafe = trackIdx !== -1 && SAFE_INDICES.has(trackIdx);
              const isStartCell = trackIdx === 0 || trackIdx === 13 || trackIdx === 26 || trackIdx === 39;
              const startRotation =
                trackIdx === 0 ? 0 : trackIdx === 13 ? 90 : trackIdx === 26 ? 180 : 270;

              return (
                <g key={`cell-${r}-${c}`}>
                  <rect
                    x={c * 100}
                    y={r * 100}
                    width={100}
                    height={100}
                    fill={customFill || (isSafe ? '#f1f5f9' : '#ffffff')}
                    stroke="#cbd5e1"
                    strokeWidth={2.5}
                  />
                  {isStartCell && (
                    <g transform={`translate(${c * 100 + 50}, ${r * 100 + 50}) rotate(${startRotation})`}>
                      <path
                        d="M -22,-8 L 4,-8 L 4,-20 L 26,0 L 4,20 L 4,8 L -22,8 Z"
                        fill="#ffffff"
                        fillOpacity={0.92}
                      />
                    </g>
                  )}
                  {isSafe && !isStartCell && (
                    <polygon
                      points="0,-30 8,-10 29,-10 12,4 18,25 0,13 -18,25 -12,4 -29,-10 -8,-10"
                      transform={`translate(${c * 100 + 50}, ${r * 100 + 52})`}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={4.5}
                      strokeLinejoin="round"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* 4 Corner Yards */}
          {[
            { color: 'red', x: 0, y: 0 },
            { color: 'green', x: 900, y: 0 },
            { color: 'yellow', x: 900, y: 900 },
            { color: 'blue', x: 0, y: 900 },
          ].map((yard) => (
            <g key={yard.color}>
              <rect
                x={yard.x}
                y={yard.y}
                width={600}
                height={600}
                fill={COLOR_HEX[yard.color].fill}
                stroke="#1e293b"
                strokeWidth={4}
              />
              <rect
                x={yard.x + 82}
                y={yard.y + 82}
                width={436}
                height={436}
                rx={48}
                fill="#ffffff"
                filter="url(#yardInnerShadow)"
              />
              {YARD_SLOTS[yard.color].map(([sr, sc], idx) => (
                <g key={idx}>
                  <circle
                    cx={sc * 100 + 50}
                    cy={sr * 100 + 50}
                    r={58}
                    fill={COLOR_HEX[yard.color].fill}
                    stroke={COLOR_HEX[yard.color].stroke}
                    strokeWidth={3}
                  />
                  <circle
                    cx={sc * 100 + 50}
                    cy={sr * 100 + 50}
                    r={44}
                    fill="#ffffff"
                    fillOpacity={0.28}
                  />
                </g>
              ))}
            </g>
          ))}

          {/* Center 3x3 Finish Home */}
          <g>
            <polygon points="600,600 750,750 600,900" fill={COLOR_HEX.red.fill} stroke="#1e293b" strokeWidth={3} />
            <polygon points="600,600 900,600 750,750" fill={COLOR_HEX.green.fill} stroke="#1e293b" strokeWidth={3} />
            <polygon points="900,600 900,900 750,750" fill={COLOR_HEX.yellow.fill} stroke="#1e293b" strokeWidth={3} />
            <polygon points="600,900 900,900 750,750" fill={COLOR_HEX.blue.fill} stroke="#1e293b" strokeWidth={3} />
            <circle cx={750} cy={750} r={48} fill="#0f172a" stroke="#facc15" strokeWidth={4} />
            <text x={750} y={766} textAnchor="middle" fontSize="42" fill="#facc15">
              👑
            </text>
          </g>

          {/* Smooth Gliding 3D Pawn Tokens */}
          {renderedTokens.map((tok) => (
            <g
              key={tok.key}
              onClick={() => tok.isLegal && onAction('move_token', { tokenIndex: tok.tokenIndex })}
              style={{
                transform: `translate(${tok.cx}px, ${tok.cy}px)`,
                transition: hopOverride
                  ? 'transform 0.08s linear'
                  : 'transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1)',
                cursor: tok.isLegal ? 'pointer' : 'default',
              }}
            >
              <circle cx={0} cy={0} r={48} fill="transparent" />

              {tok.isLegal && (
                <circle
                  cx={0}
                  cy={8}
                  r={42 * tok.scale}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={7}
                  strokeDasharray="12 6"
                >
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0 0 8"
                    to="360 0 8"
                    dur="1.6s"
                    repeatCount="indefinite"
                  />
                </circle>
              )}

              {/* Classic Ludo King 3D Pawn / Pin Piece */}
              <g
                transform={`scale(${tok.scale})`}
                filter="url(#tokenShadow)"
              >
                {/* Ground base rim */}
                <ellipse cx={0} cy={14} rx={27} ry={13} fill={COLOR_HEX[tok.color].stroke} />
                <ellipse cx={0} cy={11} rx={25} ry={11} fill={COLOR_HEX[tok.color].fill} stroke="#ffffff" strokeWidth={3.5} />
                {/* Tapered pawn body */}
                <path
                  d="M -18,10 Q -14,-8 -7,-16 L 7,-16 Q 14,-8 18,10 Z"
                  fill={COLOR_HEX[tok.color].fill}
                  stroke="#ffffff"
                  strokeWidth={3}
                  strokeLinejoin="round"
                />
                {/* Pawn spherical head */}
                <circle
                  cx={0}
                  cy={-21}
                  r={17}
                  fill={COLOR_HEX[tok.color].fill}
                  stroke="#ffffff"
                  strokeWidth={3.5}
                />
                {/* Specular gloss highlight */}
                <circle cx={-5} cy={-26} r={5} fill="#ffffff" fillOpacity={0.75} />
              </g>
            </g>
          ))}
        </svg>
        </div>

        {/* Desktop Right Corner Docks (Green top-right, Yellow bottom-right) */}
        <div className="hidden md:flex flex-col justify-between py-1 gap-2">
          <div>{renderCornerDock(topRightPlayer, 'right')}</div>
          <div>{renderCornerDock(bottomRightPlayer, 'right')}</div>
        </div>
      </div>

      {/* Mobile Bottom Corner Players (Blue = Bottom-Left, Yellow = Bottom-Right) */}
      <div className="grid grid-cols-2 gap-2 md:hidden">
        {renderCornerDock(bottomLeftPlayer, 'left')}
        {renderCornerDock(bottomRightPlayer, 'right')}
      </div>

      {/* Quick Mobile Thumb Roll Prompt when it's your turn to roll */}
      {state.phase === 'roll' && isMyTurn && (
        <button
          type="button"
          onClick={() => onAction('roll_dice')}
          className="md:hidden w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 cursor-pointer"
        >
          <Dices className="w-5 h-5" />
          Tap Here or Your Dice to Roll!
        </button>
      )}

      <div className="px-3 py-1 rounded-2xl bg-slate-900/50 border border-white/5 text-[11px] text-slate-400 flex items-center justify-center gap-1.5 text-center">
        <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>Roll 6 to exit • Bonus roll on 6, capture, or Home • Star squares are safe!</span>
      </div>
    </div>
  );
};
