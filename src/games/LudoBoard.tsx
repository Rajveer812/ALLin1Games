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

const COLOR_HEX: Record<string, { fill: string; light: string; stroke: string; text: string }> = {
  red: { fill: '#ef4444', light: '#fca5a5', stroke: '#991b1b', text: 'text-rose-400' },
  green: { fill: '#22c55e', light: '#86efac', stroke: '#166534', text: 'text-emerald-400' },
  yellow: { fill: '#eab308', light: '#fde047', stroke: '#854d0e', text: 'text-amber-300' },
  blue: { fill: '#3b82f6', light: '#93c5fd', stroke: '#1e40af', text: 'text-sky-400' },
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

interface LudoBoardProps {
  state: LudoState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const LudoBoard: React.FC<LudoBoardProps> = ({ state, currentUserId, onAction }) => {
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const prevDiceRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string>(state.phase);

  useEffect(() => {
    if (state.diceValue && state.diceValue !== prevDiceRef.current) {
      sound.playDiceRoll();
    }
    prevDiceRef.current = state.diceValue;
  }, [state.diceValue]);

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
  const coordGroups = new Map<string, Array<{ userId: number; color: string; tokenIndex: number; progress: number }>>();
  for (const player of state.players) {
    player.tokens.forEach((prog, tokenIndex) => {
      const [r, c] = getTokenBoardPos(player.color, tokenIndex, prog);
      const key = `${r.toFixed(2)},${c.toFixed(2)}`;
      if (!coordGroups.has(key)) coordGroups.set(key, []);
      coordGroups.get(key)!.push({ userId: player.userId, color: player.color, tokenIndex, progress: prog });
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Status Banner + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-white/10 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3">
          {activePlayer && (
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shadow ring-2 ring-white/20"
              style={{ backgroundColor: COLOR_HEX[activePlayer.color].fill }}
            >
              {activePlayer.avatarEmoji}
            </div>
          )}
          <div>
            <div className="text-sm font-bold text-white">
              {state.phase === 'finished'
                ? `🏆 ${winner?.displayName} Wins Ludo!`
                : isMyTurn
                  ? state.phase === 'roll'
                    ? 'Your Turn — Roll the Dice!'
                    : `Your Turn — Move a Token (Rolled ${state.diceValue})`
                  : `${activePlayer?.displayName}'s Turn`}
            </div>
            <div className="text-xs text-slate-300">{state.lastEvent}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {turnSecLeft !== null && state.phase !== 'finished' && (
            <div
              className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1 border ${
                turnSecLeft <= 5
                  ? 'bg-rose-500/20 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-slate-800 border-white/10 text-cyan-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {turnSecLeft}s
            </div>
          )}
          {state.diceValue && (
            <div className="w-11 h-11 rounded-xl bg-white text-slate-950 font-extrabold text-xl flex items-center justify-center shadow-lg">
              {state.diceValue}
            </div>
          )}
          {state.phase !== 'finished' && (
            <button
              type="button"
              disabled={!isMyTurn || state.phase !== 'roll'}
              onClick={() => onAction('roll_dice')}
              className={`px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition cursor-pointer ${
                isMyTurn && state.phase === 'roll'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-lg shadow-amber-500/25 animate-pulse'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Dices className="w-5 h-5" />
              Roll Dice
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_220px] gap-4 items-start">
        {/* 15x15 SVG Ludo Board */}
        <div className="w-full max-w-[560px] mx-auto bg-slate-950 p-2 sm:p-3 rounded-3xl border border-white/15 shadow-2xl">
          <svg viewBox="0 0 1500 1500" className="w-full h-auto rounded-2xl overflow-hidden bg-slate-100">
            {/* Base track cells */}
            {Array.from({ length: 15 }).map((_, r) =>
              Array.from({ length: 15 }).map((__, c) => {
                // Skip yards and center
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
                        y={r * 100 + 64}
                        textAnchor="middle"
                        fontSize="48"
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
                <rect
                  x={yard.x + 85}
                  y={yard.y + 85}
                  width={430}
                  height={430}
                  rx={42}
                  fill="#ffffff"
                />
                {YARD_SLOTS[yard.color].map(([sr, sc], idx) => (
                  <circle
                    key={idx}
                    cx={sc * 100 + 50}
                    cy={sr * 100 + 50}
                    r={55}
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
              <circle cx={750} cy={750} r={44} fill="#0f172a" />
              <text x={750} y={765} textAnchor="middle" fontSize="42" fill="#facc15">
                👑
              </text>
            </g>

            {/* Render All Tokens */}
            {Array.from(coordGroups.entries()).map(([coordKey, group]) => {
              const [baseR, baseC] = coordKey.split(',').map(Number);
              return group.map((tok, idxInCell) => {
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

                return (
                  <g
                    key={`${tok.color}-${tok.tokenIndex}`}
                    onClick={() => isLegal && onAction('move_token', { tokenIndex: tok.tokenIndex })}
                    style={{
                      cursor: isLegal ? 'pointer' : 'default',
                      transition: 'all 0.22s ease',
                    }}
                  >
                    {isLegal && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={44 * scale}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth={8}
                        strokeDasharray="12 6"
                      >
                        <animateTransform
                          attributeName="transform"
                          type="rotate"
                          from={`0 ${cx} ${cy}`}
                          to={`360 ${cx} ${cy}`}
                          dur="2s"
                          repeatCount="indefinite"
                        />
                      </circle>
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={33 * scale}
                      fill={COLOR_HEX[tok.color].fill}
                      stroke="#ffffff"
                      strokeWidth={6}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={16 * scale}
                      fill={isLegal ? '#ffffff' : COLOR_HEX[tok.color].stroke}
                    />
                  </g>
                );
              });
            })}
          </svg>
        </div>

        {/* Player Progress Sidebar */}
        <div className="space-y-2.5">
          {state.players.map((p) => {
            const active = p.userId === state.turnUserId && state.phase !== 'finished';
            return (
              <div
                key={p.userId}
                className={`p-3 rounded-2xl border transition ${
                  active
                    ? 'bg-slate-800/90 border-amber-400/60 shadow-lg'
                    : 'bg-slate-900/70 border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0"
                      style={{ backgroundColor: COLOR_HEX[p.color].fill }}
                    >
                      {p.avatarEmoji}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                        {p.displayName}
                        {p.isBot && <Bot className="w-3 h-3 text-cyan-300 shrink-0" />}
                      </div>
                      <div className={`text-[11px] uppercase font-semibold ${COLOR_HEX[p.color].text}`}>
                        {p.color}
                      </div>
                    </div>
                  </div>
                  {state.winnerId === p.userId && <Trophy className="w-4 h-4 text-amber-400 shrink-0" />}
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  {p.tokens.map((t, idx) => (
                    <span
                      key={idx}
                      className={`h-2 flex-1 rounded-full ${
                        t === 56 ? 'bg-emerald-400' : t >= 0 ? 'bg-white/60' : 'bg-white/15'
                      }`}
                    />
                  ))}
                  <span className="text-[11px] text-slate-400 ml-1">{p.finishedCount}/4</span>
                </div>
              </div>
            );
          })}

          <div className="p-3 rounded-2xl bg-slate-900/50 border border-white/5 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300 flex items-center gap-1">
              <Star className="w-3.5 h-3.5 text-amber-400" /> Fair Rules
            </div>
            <p>Roll 6 to exit yard. 6, capture, or reaching Home grants a bonus roll. Star squares are safe!</p>
          </div>
        </div>
      </div>
    </div>
  );
};
