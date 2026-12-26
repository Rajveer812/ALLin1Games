import React, { useEffect, useRef } from 'react';
import { Trophy, Play, Pause, SkipForward, Sparkles } from 'lucide-react';
import { BingoState } from '../types';
import { sound } from '../lib/sound';

const HEADERS = [
  { letter: 'B', color: 'bg-rose-500' },
  { letter: 'I', color: 'bg-amber-500' },
  { letter: 'N', color: 'bg-emerald-500' },
  { letter: 'G', color: 'bg-sky-500' },
  { letter: 'O', color: 'bg-violet-500' },
];

function getBallBadgeColor(n: number) {
  if (n <= 15) return 'from-rose-500 to-red-600';
  if (n <= 30) return 'from-amber-400 to-orange-500';
  if (n <= 45) return 'from-emerald-400 to-green-600';
  if (n <= 60) return 'from-sky-400 to-blue-600';
  return 'from-violet-500 to-purple-600';
}

interface BingoBoardProps {
  state: BingoState;
  currentUserId: number;
  isHost: boolean;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const BingoBoard: React.FC<BingoBoardProps> = ({
  state,
  currentUserId,
  isHost,
  onAction,
}) => {
  const prevBallRef = useRef<number | null>(state.lastBall?.number ?? null);
  const prevPhaseRef = useRef<string>(state.phase);

  useEffect(() => {
    const num = state.lastBall?.number ?? null;
    if (num && num !== prevBallRef.current) {
      sound.playBingoBall();
    }
    prevBallRef.current = num;
  }, [state.lastBall?.number]);

  useEffect(() => {
    if (state.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      sound.playWinFanfare();
    }
    prevPhaseRef.current = state.phase;
  }, [state.phase]);

  const calledSet = new Set(state.calledNumbers);
  const winner = state.players.find((p) => p.userId === state.winnerId);
  const winningCells = new Set(
    (state.winningLine || []).map(([r, c]) => `${r},${c}`)
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Top Ball Call Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-white/10 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3.5">
          {state.lastBall ? (
            <div
              key={state.lastBall.number}
              className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${getBallBadgeColor(
                state.lastBall.number
              )} flex flex-col items-center justify-center shadow-xl ring-2 ring-white/30 animate-ball-pop`}
            >
              <span className="text-[10px] font-black text-white/90 leading-none">
                {state.lastBall.label.split('-')[0]}
              </span>
              <span className="text-xl font-black text-white leading-tight">
                {state.lastBall.number}
              </span>
            </div>
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-slate-800 flex items-center justify-center text-slate-400 font-bold">
              --
            </div>
          )}
          <div>
            <div className="text-sm font-bold text-white">
              {state.phase === 'finished'
                ? `🏆 ${winner?.displayName} Got BINGO!`
                : state.lastEvent}
            </div>
            <div className="text-xs text-slate-400">
              {state.calledNumbers.length} called • {state.remainingCount} remaining
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isHost && state.phase === 'playing' && (
            <>
              <button
                type="button"
                onClick={() => onAction('toggle_auto_draw')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {state.autoDraw ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {state.autoDraw ? 'Pause Auto' : 'Resume Auto'}
              </button>
              <button
                type="button"
                onClick={() => onAction('draw_ball')}
                className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Draw Ball
              </button>
            </>
          )}
          {state.phase === 'playing' && (
            <button
              type="button"
              onClick={() => onAction('claim_bingo')}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-rose-500 to-violet-600 hover:brightness-110 text-white font-black text-sm shadow-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              BINGO!
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Player's 5x5 Card + Called Balls Board */}
      <div className="grid md:grid-cols-[1fr_260px] gap-3 items-start">
        {/* My 5x5 Card */}
        <div className="bg-slate-900/75 border border-white/10 rounded-3xl p-3 sm:p-4 max-w-[min(100%,calc(100vh-245px),390px)] w-full mx-auto shadow-2xl">
          <div className="grid grid-cols-5 gap-2 mb-2">
            {HEADERS.map((h) => (
              <div
                key={h.letter}
                className={`${h.color} text-white font-black text-xl py-2 rounded-xl text-center shadow`}
              >
                {h.letter}
              </div>
            ))}
          </div>

          {state.myCard && state.myDaubed && (
            <div className="grid grid-cols-5 gap-2">
              {state.myCard.map((row, r) =>
                row.map((val, c) => {
                  const isDaubed = state.myDaubed![r][c];
                  const isFree = val === 'FREE';
                  const isCalled = !isFree && calledSet.has(val as number);
                  const isWinningCell = winningCells.has(`${r},${c}`);

                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      disabled={state.phase !== 'playing'}
                      onClick={() => {
                        sound.playDaub();
                        onAction('daub_cell', { row: r, col: c });
                      }}
                      className={`aspect-square rounded-xl font-extrabold text-base sm:text-lg flex items-center justify-center transition relative cursor-pointer border ${
                        isWinningCell
                          ? 'bg-amber-400 text-slate-950 border-white ring-2 ring-amber-200 scale-105 animate-pulse'
                          : isDaubed
                            ? 'bg-gradient-to-br from-violet-500 to-indigo-600 text-white border-violet-300 shadow-lg animate-stamp-pop'
                            : isCalled
                              ? 'bg-slate-800/90 text-emerald-300 border-emerald-400/50 hover:bg-slate-700'
                              : 'bg-slate-950/70 text-slate-200 border-white/10 hover:bg-slate-900'
                      }`}
                    >
                      {isFree ? '★' : val}
                      {isDaubed && !isFree && (
                        <span className="absolute inset-1 rounded-lg border-2 border-white/40 pointer-events-none" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-400 text-center mt-3">
            Tap called numbers to daub your card. Complete any row, column, or diagonal and hit{' '}
            <span className="text-amber-300 font-bold">BINGO!</span>
          </p>
        </div>

        {/* Called Numbers Tracker + Players */}
        <div className="space-y-3">
          <div className="bg-slate-900/75 border border-white/10 rounded-2xl p-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Called Numbers ({state.calledNumbers.length}/75)
            </div>
            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 75 }, (_, i) => i + 1).map((num) => {
                const called = calledSet.has(num);
                const isLatest = state.lastBall?.number === num;
                return (
                  <div
                    key={num}
                    className={`text-[10px] font-bold py-1 rounded text-center ${
                      isLatest
                        ? 'bg-amber-400 text-slate-950 ring-1 ring-white'
                        : called
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-950/60 text-slate-600'
                    }`}
                  >
                    {num}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-slate-900/75 border border-white/10 rounded-2xl p-3 space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
              Players
            </div>
            {state.players.map((p) => (
              <div
                key={p.userId}
                className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-950/50"
              >
                <span className="text-white font-semibold truncate">
                  {p.avatarEmoji} {p.displayName} {p.userId === currentUserId ? '(You)' : ''}
                </span>
                <span className="flex items-center gap-1 text-violet-300 font-bold">
                  {state.winnerId === p.userId && <Trophy className="w-3.5 h-3.5 text-amber-400" />}
                  {p.daubCount}/25
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
