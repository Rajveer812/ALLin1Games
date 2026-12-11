import React, { useEffect, useRef, useState } from 'react';
import { Dices, Trophy, Star, Clock, Bot } from 'lucide-react';
import { LudoState } from '../types';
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

const COLOR_HEX: Record<string, { fill: string; light: string; stroke: string; text: string; ring: string }> = {
  red: { fill: '#ef4444', light: '#fca5a5', stroke: '#991b1b', text: 'text-rose-400', ring: 'ring-rose-400' },
  green: { fill: '#22c55e', light: '#86efac', stroke: '#166534', text: 'text-emerald-400', ring: 'ring-emerald-400' },
  yellow: { fill: '#eab308', light: '#fde047', stroke: '#854d0e', text: 'text-amber-300', ring: 'ring-amber-300' },
  blue: { fill: '#3b82f6', light: '#93c5fd', stroke: '#1e40af', text: 'text-sky-400', ring: 'ring-sky-400' },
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

const DiceFace: React.FC<{ value: number | null; accentColor?: string; rollingKey?: number }> = ({
  value,
  accentColor = '#ffffff',
  rollingKey = 0,
}) => {
  const pips = value ? PIP_POSITIONS[value] || [] : [];
  return (
    <div
      key={rollingKey}
      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white shadow-xl flex items-center justify-center border-2 shrink-0 ${
        rollingKey > 0 ? 'animate-dice-tumble' : ''
      }`}
      style={{ borderColor: accentColor }}
    >
      {value ? (
        <svg viewBox="0 0 100 100" className="w-full h-full p-1">
          {pips.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r={10.5} fill="#0f172a" />
          ))}
        </svg>
      ) : (
        <Dices className="w-6 h-6 text-slate-400" />
      )}
    </div>
  );
};

interface LudoBoardProps {
  state: LudoState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const LudoBoard: React.FC<LudoBoardProps> = ({ state, currentUserId, onAction }) => {
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const prevRollSeqRef = useRef<number>(state.lastRoll?.seq || 0);
  const prevMoveSeqRef = useRef<number>(state.lastMove?.seq || 0);
  const prevPhaseRef = useRef<string>(state.phase);

  // Play dice roll sound & trigger animation for ALL players (including opponents!)
  useEffect(() => {
    const seq = state.lastRoll?.seq || 0;
    if (seq > prevRollSeqRef.current) {
      sound.playDiceRoll();
    }
    prevRollSeqRef.current = seq;
  }, [state.lastRoll?.seq]);

  // Play move sound when any player moves a token
  useEffect(() => {
    const mSeq = state.lastMove?.seq || 0;
    if (mSeq > prevMoveSeqRef.current) {
      sound.playMove();
    }
    prevMoveSeqRef.current = mSeq;
  }, [state.lastMove?.seq]);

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

  const displayedDice = state.diceValue ?? state.lastRoll?.value ?? null;
  const rollerColor = state.lastRoll
    ? COLOR_HEX[state.lastRoll.color]?.fill
    : activePlayer
      ? COLOR_HEX[activePlayer.color]?.fill
      : '#e2e8f0';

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
      const [r, c] = getTokenBoardPos(player.color, tokenIndex, prog);
      const key = `${r.toFixed(2)},${c.toFixed(2)}`;
      if (!coordGroups.has(key)) coordGroups.set(key, []);
      coordGroups.get(key)!.push({
        userId: player.userId,
        color: player.color,
        tokenIndex,
        progress: prog,
      });
    });
  }

  // Flatten tokens in stable order so SVG `<g>` elements reuse DOM nodes and glide smoothly!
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

  // Sort stably by key so React never remounts `<g>` on position change (preserves CSS transform glide)
  renderedTokens.sort((a, b) => (a.isLegal === b.isLegal ? a.key.localeCompare(b.key) : a.isLegal ? 1 : -1));

  return (
    <div className="flex flex-col gap-3">
      {/* Compact Top Players Strip (always visible on mobile & desktop!) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {state.players.map((p) => {
          const active = p.userId === state.turnUserId && state.phase !== 'finished';
          const isMe = p.userId === currentUserId;
          return (
            <div
              key={p.userId}
              className={`p-2 sm:p-2.5 rounded-2xl border transition-all duration-200 ${
                active
                  ? `bg-slate-800/95 border-amber-400 shadow-lg ring-1 ring-amber-400/50 scale-[1.01]`
                  : 'bg-slate-900/70 border-white/10 opacity-85'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-sm shrink-0 ${
                      active ? 'ring-2 ring-white' : ''
                    }`}
                    style={{ backgroundColor: COLOR_HEX[p.color].fill }}
                  >
                    {p.avatarEmoji}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-bold text-white truncate flex items-center gap-1">
                      {p.displayName}
                      {isMe && <span className="text-[9px] text-cyan-300">(You)</span>}
                      {p.isBot && <Bot className="w-3 h-3 text-cyan-300 shrink-0" />}
                    </div>
                    <div className="flex items-center gap-1 mt-1">
                      {p.tokens.map((t, idx) => (
                        <span
                          key={idx}
                          className={`h-1.5 w-3 rounded-full transition-colors ${
                            t === 56 ? 'bg-emerald-400' : t >= 0 ? 'bg-white/75' : 'bg-white/20'
                          }`}
                        />
                      ))}
                      <span className="text-[10px] text-slate-400 ml-0.5">{p.finishedCount}/4</span>
                    </div>
                  </div>
                </div>
                {state.winnerId === p.userId && <Trophy className="w-4 h-4 text-amber-400 shrink-0" />}
              </div>
            </div>
          );
        })}
      </div>

      {/* 15x15 SVG Ludo Board */}
      <div className="w-full max-w-[540px] mx-auto bg-slate-950 p-1.5 sm:p-3 rounded-3xl border border-white/15 shadow-2xl">
        <svg viewBox="0 0 1500 1500" className="w-full h-auto rounded-2xl overflow-hidden bg-slate-100 select-none">
          <defs>
            <filter id="tokenShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#000000" floodOpacity="0.35" />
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

              return (
                <g key={`cell-${r}-${c}`}>
                  <rect
                    x={c * 100}
                    y={r * 100}
                    width={100}
                    height={100}
                    fill={customFill || '#f8fafc'}
                    stroke="#cbd5e1"
                    strokeWidth={2}
                  />
                  {isSafe && (
                    <text
                      x={c * 100 + 50}
                      y={r * 100 + 66}
                      textAnchor="middle"
                      fontSize="50"
                      fill={customFill ? '#ffffff' : '#64748b'}
                    >
                      ★
                    </text>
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
              <rect x={yard.x + 85} y={yard.y + 85} width={430} height={430} rx={44} fill="#ffffff" />
              {YARD_SLOTS[yard.color].map(([sr, sc], idx) => (
                <circle
                  key={idx}
                  cx={sc * 100 + 50}
                  cy={sr * 100 + 50}
                  r={56}
                  fill={COLOR_HEX[yard.color].light}
                  stroke={COLOR_HEX[yard.color].stroke}
                  strokeWidth={4}
                />
              ))}
            </g>
          ))}

          {/* Center 3x3 Finish Home */}
          <g>
            <polygon points="600,600 750,750 600,900" fill={COLOR_HEX.red.fill} stroke="#0f172a" strokeWidth={3} />
            <polygon points="600,600 900,600 750,750" fill={COLOR_HEX.green.fill} stroke="#0f172a" strokeWidth={3} />
            <polygon points="900,600 900,900 750,750" fill={COLOR_HEX.yellow.fill} stroke="#0f172a" strokeWidth={3} />
            <polygon points="600,900 900,900 750,750" fill={COLOR_HEX.blue.fill} stroke="#0f172a" strokeWidth={3} />
            <circle cx={750} cy={750} r={46} fill="#0f172a" />
            <text x={750} y={766} textAnchor="middle" fontSize="42" fill="#facc15">
              👑
            </text>
          </g>

          {/* Smooth Gliding Tokens */}
          {renderedTokens.map((tok) => (
            <g
              key={tok.key}
              onClick={() => tok.isLegal && onAction('move_token', { tokenIndex: tok.tokenIndex })}
              style={{
                transform: `translate(${tok.cx}px, ${tok.cy}px)`,
                transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1)',
                cursor: tok.isLegal ? 'pointer' : 'default',
              }}
            >
              {/* Generous invisible tap target for mobile */}
              <circle cx={0} cy={0} r={48} fill="transparent" />

              {tok.isLegal && (
                <circle
                  cx={0}
                  cy={0}
                  r={45 * tok.scale}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={8}
                  strokeDasharray="12 6"
                >
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0 0 0"
                    to="360 0 0"
                    dur="1.8s"
                    repeatCount="indefinite"
                  />
                </circle>
              )}

              <g filter="url(#tokenShadow)">
                <circle
                  cx={0}
                  cy={0}
                  r={34 * tok.scale}
                  fill={COLOR_HEX[tok.color].fill}
                  stroke="#ffffff"
                  strokeWidth={6}
                />
                <circle
                  cx={0}
                  cy={0}
                  r={16 * tok.scale}
                  fill={tok.isLegal ? '#ffffff' : COLOR_HEX[tok.color].stroke}
                />
              </g>
            </g>
          ))}
        </svg>
      </div>

      {/* Thumb-Zone Dice & Turn Control Tray (shows live dice for BOTH player & opponents!) */}
      <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-3 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-3 shadow-xl">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <DiceFace
            value={displayedDice}
            accentColor={rollerColor}
            rollingKey={state.lastRoll?.seq || 0}
          />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-white truncate">
              {state.phase === 'finished'
                ? `🏆 ${winner?.displayName} Wins Ludo!`
                : isMyTurn
                  ? state.phase === 'roll'
                    ? 'Your Turn — Roll the Dice!'
                    : `Rolled ${state.diceValue} — Tap a glowing token!`
                  : `${activePlayer?.displayName}'s Turn`}
            </div>
            <div className="text-[11px] sm:text-xs text-slate-300 truncate">
              {state.lastRoll && !isMyTurn
                ? `${state.lastRoll.displayName} rolled ${state.lastRoll.value}${
                    state.lastRoll.outcome === 'no_moves'
                      ? ' (No moves)'
                      : state.lastRoll.outcome === 'forfeited'
                        ? ' (Three 6s!)'
                        : ''
                  } • ${state.lastEvent}`
                : state.lastEvent}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {turnSecLeft !== null && state.phase !== 'finished' && (
            <div
              className={`px-2.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1 border ${
                turnSecLeft <= 5
                  ? 'bg-rose-500/20 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-slate-800 border-white/10 text-cyan-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {turnSecLeft}s
            </div>
          )}

          {state.phase !== 'finished' && (
            <button
              type="button"
              disabled={!isMyTurn || state.phase !== 'roll'}
              onClick={() => onAction('roll_dice')}
              className={`flex-1 sm:flex-none px-5 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                isMyTurn && state.phase === 'roll'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-lg shadow-amber-500/30 animate-pulse'
                  : 'bg-slate-800 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Dices className="w-5 h-5" />
              {isMyTurn
                ? state.phase === 'roll'
                  ? 'Roll Dice'
                  : `Move (${state.diceValue})`
                : `${activePlayer?.displayName}'s Roll`}
            </button>
          )}
        </div>
      </div>

      {/* Subtle Rules Footer */}
      <div className="px-3 py-2 rounded-2xl bg-slate-900/50 border border-white/5 text-[11px] text-slate-400 flex items-center justify-center gap-1.5 text-center">
        <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>Roll 6 to exit yard • Bonus roll on 6, capture, or Home • Star squares are safe!</span>
      </div>
    </div>
  );
};
