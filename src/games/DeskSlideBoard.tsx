import React, { useEffect, useRef, useState } from 'react';
import { Trophy, Clock, Bot, Hand } from 'lucide-react';
import { DeskSlideState } from '../types';
import { sound } from '../lib/sound';

const NODE_COORDS: Array<[number, number]> = [
  [60, 60],   // 0 top-left
  [200, 60],  // 1 top-mid
  [340, 60],  // 2 top-right
  [60, 200],  // 3 mid-left
  [200, 200], // 4 center
  [340, 200], // 5 mid-right
  [60, 340],  // 6 bot-left
  [200, 340], // 7 bot-mid
  [340, 340], // 8 bot-right
];

const ADJACENCY: Record<number, number[]> = {
  0: [1, 3, 4],
  1: [0, 2, 4],
  2: [1, 5, 4],
  3: [0, 6, 4],
  4: [0, 1, 2, 3, 5, 6, 7, 8],
  5: [2, 8, 4],
  6: [3, 7, 4],
  7: [6, 8, 4],
  8: [5, 7, 4],
};

// All unique lines to draw on the desk matrix (matching the classic school-table figure)
const BOARD_LINES: Array<[number, number]> = [
  [0, 2], // top horizontal
  [3, 5], // mid horizontal
  [6, 8], // bottom horizontal
  [0, 6], // left vertical
  [1, 7], // mid vertical
  [2, 8], // right vertical
  [0, 8], // main diagonal \
  [2, 6], // main diagonal /
];

interface DeskSlideBoardProps {
  state: DeskSlideState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const DeskSlideBoard: React.FC<DeskSlideBoardProps> = ({
  state,
  currentUserId,
  onAction,
}) => {
  const [selectedNode, setSelectedNode] = useState<number | null>(null);
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const prevMoveSeqRef = useRef<number>(state.lastMove?.seq || 0);
  const prevPhaseRef = useRef<string>(state.phase);

  useEffect(() => {
    const seq = state.lastMove?.seq || 0;
    if (seq > prevMoveSeqRef.current) {
      sound.playMove();
      setSelectedNode(null);
    }
    prevMoveSeqRef.current = seq;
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

  const validSlideTargets =
    isMyTurn && state.phase === 'sliding' && selectedNode !== null
      ? ADJACENCY[selectedNode].filter((n) => !state.board[n])
      : [];

  const handleNodeClick = (nodeIdx: number) => {
    if (!isMyTurn || state.phase === 'finished') return;

    if (state.phase === 'placing') {
      if (!state.board[nodeIdx]) {
        onAction('place', { node: nodeIdx });
      }
      return;
    }

    if (state.phase === 'sliding') {
      const cell = state.board[nodeIdx];
      if (cell && cell.seat === state.mySeat) {
        setSelectedNode((prev) => (prev === nodeIdx ? null : nodeIdx));
        return;
      }
      if (selectedNode !== null && validSlideTargets.includes(nodeIdx)) {
        onAction('slide', { from: selectedNode, to: nodeIdx });
      }
    }
  };

  return (
    <div className="flex flex-col gap-3 max-w-[540px] mx-auto w-full">
      {/* Players Header */}
      <div className="grid grid-cols-2 gap-2.5">
        {state.players.map((p) => {
          const active = p.userId === state.turnUserId && state.phase !== 'finished';
          return (
            <div
              key={p.userId}
              className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                active
                  ? 'bg-slate-800/95 border-pink-400 shadow-lg ring-1 ring-pink-400/40'
                  : 'bg-slate-900/75 border-white/10 opacity-85'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-sm shrink-0"
                  style={{ backgroundColor: p.color }}
                >
                  {p.avatarEmoji}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                    {p.displayName} {p.userId === currentUserId ? '(You)' : ''}
                    {p.isBot && <Bot className="w-3 h-3 text-cyan-300 shrink-0" />}
                  </div>
                  <div className="text-[11px] flex items-center gap-1 mt-0.5">
                    {p.items.map((item, idx) => (
                      <span
                        key={idx}
                        className={idx < p.placedCount ? 'opacity-30' : 'opacity-100'}
                      >
                        {item}
                      </span>
                    ))}
                    <span className="text-slate-400 ml-1">({p.placedCount}/3)</span>
                  </div>
                </div>
              </div>
              {state.winnerId === p.userId && <Trophy className="w-4 h-4 text-amber-400 shrink-0" />}
            </div>
          );
        })}
      </div>

      {/* Status Bar */}
      <div className="bg-slate-900/85 border border-white/10 rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Hand className="w-4 h-4 text-pink-400 shrink-0" />
          <span className="font-bold text-white truncate">
            {state.phase === 'finished'
              ? `🏆 ${winner?.displayName} Connected 3 in a Row!`
              : state.lastEvent}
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

      {/* School Desk Matrix Board */}
      <div className="w-full max-w-[min(100%,calc(100vh-265px),400px)] mx-auto rounded-3xl p-3 bg-gradient-to-br from-amber-900/50 via-amber-950/60 to-slate-900 border-2 border-amber-700/40 shadow-2xl">
        <svg viewBox="0 0 400 400" className="w-full h-auto select-none">
          {/* Chalk / Pencil Desk Lines */}
          {BOARD_LINES.map(([a, b], i) => (
            <line
              key={i}
              x1={NODE_COORDS[a][0]}
              y1={NODE_COORDS[a][1]}
              x2={NODE_COORDS[b][0]}
              y2={NODE_COORDS[b][1]}
              stroke="#e2e8f0"
              strokeWidth={5}
              strokeLinecap="round"
              strokeOpacity={0.75}
            />
          ))}

          {/* Winning Line Highlight */}
          {state.winningLine && state.winningLine.length === 3 && (
            <line
              x1={NODE_COORDS[state.winningLine[0]][0]}
              y1={NODE_COORDS[state.winningLine[0]][1]}
              x2={NODE_COORDS[state.winningLine[2]][0]}
              y2={NODE_COORDS[state.winningLine[2]][1]}
              stroke="#facc15"
              strokeWidth={12}
              strokeLinecap="round"
              strokeOpacity={0.85}
            />
          )}

          {/* 9 Intersection Nodes (Pads & Empty Targets) */}
          {NODE_COORDS.map(([cx, cy], idx) => {
            const cell = state.board[idx];
            const isSelected = selectedNode === idx;
            const isSlideTarget = validSlideTargets.includes(idx);
            const isPlaceTarget = isMyTurn && state.phase === 'placing' && !cell;
            const isOwnPiece =
              isMyTurn && state.phase === 'sliding' && cell && cell.seat === state.mySeat;

            return (
              <g
                key={`pad-${idx}`}
                onClick={() => handleNodeClick(idx)}
                style={{
                  cursor:
                    isPlaceTarget || isSlideTarget || isOwnPiece ? 'pointer' : 'default',
                }}
              >
                {/* Generous touch target */}
                <circle cx={cx} cy={cy} r={34} fill="transparent" />

                {/* Highlight ring for valid targets or selected piece */}
                {(isSlideTarget || isSelected) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={28}
                    fill="none"
                    stroke={isSelected ? '#facc15' : '#22d3ee'}
                    strokeWidth={3.5}
                    strokeDasharray={isSlideTarget ? '6 4' : undefined}
                  />
                )}

                {/* Node pad */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSlideTarget || isPlaceTarget ? 14 : 10}
                  fill={
                    isSlideTarget
                      ? 'rgba(34, 211, 238, 0.35)'
                      : isPlaceTarget
                        ? 'rgba(255, 255, 255, 0.25)'
                        : '#1e293b'
                  }
                  stroke={isSlideTarget ? '#22d3ee' : '#94a3b8'}
                  strokeWidth={2}
                  style={{ transition: 'all 0.2s ease' }}
                />
              </g>
            );
          })}

          {/* Smooth Gliding Pieces keyed by stable (seat, itemIndex) */}
          {state.board
            .map((cell, idx) => (cell ? { cell, idx } : null))
            .filter((item): item is { cell: { seat: 0 | 1; itemIndex: number }; idx: number } =>
              Boolean(item)
            )
            .sort((a, b) =>
              a.cell.seat === b.cell.seat
                ? a.cell.itemIndex - b.cell.itemIndex
                : a.cell.seat - b.cell.seat
            )
            .map(({ cell, idx }) => {
              const [cx, cy] = NODE_COORDS[idx];
              const owner = state.players[cell.seat];
              const isSelected = selectedNode === idx;
              const isWinningNode = state.winningLine?.includes(idx);
              const isOwnPiece =
                isMyTurn && state.phase === 'sliding' && cell.seat === state.mySeat;

              return (
                <g
                  key={`piece-${cell.seat}-${cell.itemIndex}`}
                  onClick={() => handleNodeClick(idx)}
                  style={{
                    transform: `translate(${cx}px, ${cy}px)`,
                    transition: 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
                    cursor: isOwnPiece ? 'pointer' : 'default',
                  }}
                >
                  <circle cx={0} cy={0} r={32} fill="transparent" />
                  <circle
                    cx={0}
                    cy={0}
                    r={isSelected ? 25 : 23}
                    fill={owner?.color || '#6366f1'}
                    stroke={isWinningNode ? '#facc15' : isSelected ? '#fde047' : '#ffffff'}
                    strokeWidth={isWinningNode || isSelected ? 4 : 3}
                  />
                  {owner && (
                    <text
                      x={0}
                      y={7}
                      textAnchor="middle"
                      fontSize="22"
                      className="pointer-events-none"
                    >
                      {owner.items[cell.itemIndex]}
                    </text>
                  )}
                </g>
              );
            })}
        </svg>
      </div>

      <div className="text-center text-[11px] text-slate-400">
        {state.phase === 'placing'
          ? 'Phase 1: Take turns placing your 3 school items on empty intersections.'
          : state.phase === 'sliding'
            ? 'Phase 2: Tap your item, then tap a glowing adjacent spot along a line to slide!'
            : 'Match complete!'}
      </div>
    </div>
  );
};
