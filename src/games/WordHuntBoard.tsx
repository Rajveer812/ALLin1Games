import React, { useEffect, useRef, useState } from 'react';
import { Clock, Sparkles, Trophy, Delete, Send, RotateCcw } from 'lucide-react';
import { WordHuntState } from '../types';
import { sound } from '../lib/sound';

function isAdjacent(a: number, b: number) {
  const r1 = Math.floor(a / 5);
  const c1 = a % 5;
  const r2 = Math.floor(b / 5);
  const c2 = b % 5;
  return Math.abs(r1 - r2) <= 1 && Math.abs(c1 - c2) <= 1 && a !== b;
}

interface WordHuntBoardProps {
  state: WordHuntState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const WordHuntBoard: React.FC<WordHuntBoardProps> = ({
  state,
  currentUserId,
  onAction,
}) => {
  const [selectedPath, setSelectedPath] = useState<number[]>([]);
  const [typedWord, setTypedWord] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const isSwipingRef = useRef(false);
  const prevFoundCountRef = useRef(state.myFoundWords.length);
  const prevPhaseRef = useRef(state.phase);

  useEffect(() => {
    if (state.myFoundWords.length > prevFoundCountRef.current) {
      sound.playPing();
    }
    prevFoundCountRef.current = state.myFoundWords.length;
  }, [state.myFoundWords.length]);

  useEffect(() => {
    if (state.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      sound.playWinFanfare();
    }
    prevPhaseRef.current = state.phase;
  }, [state.phase]);

  useEffect(() => {
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 300);
    return () => clearInterval(id);
  }, [state.endsAt]);

  const activeWord = selectedPath.map((idx) => state.grid[idx]).join('');
  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);
  const winner = state.players.find((p) => p.userId === state.winnerId);

  const submitPath = (path: number[]) => {
    if (path.length !== 4 && path.length !== 5) return;
    onAction('submit_word', { tileIndices: path });
    setSelectedPath([]);
  };

  const handleTileTap = (idx: number) => {
    if (state.phase !== 'playing') return;
    if (selectedPath.length === 0) {
      setSelectedPath([idx]);
      return;
    }
    const last = selectedPath[selectedPath.length - 1];
    if (idx === last) {
      setSelectedPath((prev) => prev.slice(0, -1));
      return;
    }
    if (selectedPath.includes(idx)) return;
    if (!isAdjacent(last, idx)) {
      // Start fresh from tapped tile if non-adjacent
      setSelectedPath([idx]);
      return;
    }
    if (selectedPath.length >= 5) return;
    setSelectedPath((prev) => [...prev, idx]);
  };

  const handleTilePointerDown = (idx: number) => {
    if (state.phase !== 'playing') return;
    isSwipingRef.current = true;
    handleTileTap(idx);
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSwipingRef.current || state.phase !== 'playing') return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const tileEl = el?.closest('[data-tile-idx]') as HTMLElement | null;
    if (!tileEl) return;
    const idx = Number(tileEl.dataset.tileIdx);
    if (!Number.isInteger(idx)) return;

    setSelectedPath((prev) => {
      if (prev.length === 0) return [idx];
      const last = prev[prev.length - 1];
      if (idx === last || prev.includes(idx)) return prev;
      if (!isAdjacent(last, idx) || prev.length >= 5) return prev;
      return [...prev, idx];
    });
  };

  const handlePointerUpGlobal = () => {
    if (!isSwipingRef.current) return;
    isSwipingRef.current = false;
    // If user swiped a 4 or 5 letter word, auto-submit on release!
    if (selectedPath.length === 4 || selectedPath.length === 5) {
      submitPath(selectedPath);
    }
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedWord.trim() || state.phase !== 'playing') return;
    onAction('submit_word', { word: typedWord.trim() });
    setTypedWord('');
  };

  return (
    <div
      className="flex flex-col gap-3 max-w-[820px] mx-auto w-full"
      onPointerUp={handlePointerUpGlobal}
    >
      {/* Top Status & Bonus Banner */}
      <div className="bg-slate-900/85 border border-white/10 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`px-3 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border ${
              secondsLeft <= 10 && state.phase === 'playing'
                ? 'bg-rose-500/20 border-rose-400 text-rose-200 animate-pulse'
                : 'bg-slate-800 border-white/10 text-cyan-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {secondsLeft}s
          </div>

          <div className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Bonus Letter: <span className="text-sm font-black text-white">{state.bonusLetter}</span> (+50)
          </div>
        </div>

        <div className="text-xs text-slate-300 font-semibold truncate">
          {state.phase === 'finished'
            ? `🏆 ${winner?.displayName} Wins!`
            : `${state.totalPossibleWords} words on grid (4–5 letters)`}
        </div>
      </div>

      {/* Main Layout: 5x5 Grid + Leaderboard / Found Words */}
      <div className="grid md:grid-cols-[1fr_260px] gap-3 items-start">
        <div className="space-y-2.5">
          {/* 5x5 Letter Grid */}
          <div
            onPointerMove={handleGridPointerMove}
            className="w-full max-w-[min(100%,calc(100vh-300px),365px)] mx-auto bg-slate-950/90 border border-white/15 rounded-3xl p-3 shadow-2xl select-none touch-none"
          >
            <div className="grid grid-cols-5 gap-2">
              {state.grid.map((letter, idx) => {
                const posInPath = selectedPath.indexOf(idx);
                const isSelected = posInPath !== -1;
                const bonusMult = state.bonusTiles[idx] || 1;
                const isBonusLetter = letter === state.bonusLetter;
                const canExtend =
                  selectedPath.length > 0 &&
                  selectedPath.length < 5 &&
                  !isSelected &&
                  isAdjacent(selectedPath[selectedPath.length - 1], idx);

                return (
                  <button
                    key={idx}
                    type="button"
                    data-tile-idx={idx}
                    disabled={state.phase !== 'playing'}
                    onPointerDown={() => handleTilePointerDown(idx)}
                    className={`relative aspect-square rounded-2xl font-black text-xl sm:text-2xl flex items-center justify-center transition-all cursor-pointer border-2 ${
                      isSelected
                        ? 'bg-gradient-to-br from-teal-400 to-cyan-500 text-slate-950 border-white scale-95 shadow-lg'
                        : bonusMult === 3
                          ? 'bg-gradient-to-br from-amber-500/30 to-orange-600/30 text-amber-200 border-amber-400/70 hover:bg-amber-500/40'
                          : bonusMult === 2
                            ? 'bg-gradient-to-br from-cyan-500/25 to-indigo-600/25 text-cyan-200 border-cyan-400/60 hover:bg-cyan-500/35'
                            : isBonusLetter
                              ? 'bg-slate-800/95 text-amber-200 border-amber-400/40 hover:bg-slate-700'
                              : canExtend
                                ? 'bg-slate-800 text-white border-teal-400/50 hover:bg-slate-700'
                                : 'bg-slate-900 text-slate-100 border-white/10 hover:bg-slate-800'
                    }`}
                  >
                    {letter}
                    {bonusMult > 1 && (
                      <span
                        className={`absolute top-1 right-1 text-[9px] font-black px-1 rounded ${
                          bonusMult === 3
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-cyan-400 text-slate-950'
                        }`}
                      >
                        {bonusMult}×
                      </span>
                    )}
                    {isSelected && (
                      <span className="absolute bottom-1 left-1.5 text-[9px] font-black text-slate-950/80">
                        {posInPath + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Word Action Bar */}
          {state.phase === 'playing' && (
            <div className="max-w-[380px] mx-auto space-y-2">
              <div className="flex items-center gap-2 bg-slate-900/80 border border-white/10 rounded-2xl p-2">
                <div className="flex-1 px-3 font-mono font-black text-base tracking-widest text-white min-h-[28px] flex items-center">
                  {activeWord || <span className="text-xs font-sans font-normal text-slate-400">Tap or drag 4–5 letters...</span>}
                </div>
                <button
                  type="button"
                  disabled={selectedPath.length === 0}
                  onClick={() => setSelectedPath((p) => p.slice(0, -1))}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
                  aria-label="Backspace letter"
                >
                  <Delete className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={selectedPath.length === 0}
                  onClick={() => setSelectedPath([])}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
                  aria-label="Clear selection"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={selectedPath.length !== 4 && selectedPath.length !== 5}
                  onClick={() => submitPath(selectedPath)}
                  className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs cursor-pointer"
                >
                  Submit
                </button>
              </div>

              <form onSubmit={handleTypedSubmit} className="flex gap-2">
                <input
                  type="text"
                  maxLength={5}
                  value={typedWord}
                  onChange={(e) => setTypedWord(e.target.value.toUpperCase())}
                  placeholder="Or type a 4–5 letter word..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950/80 border border-white/10 text-xs font-mono uppercase tracking-wider text-white focus:border-teal-400 outline-none"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right Sidebar: Live Standings + Found Words + Missed Words */}
        <div className="space-y-3">
          <div className="bg-slate-900/75 border border-white/10 rounded-2xl p-3 space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
              Scoreboard
            </div>
            {sortedPlayers.map((p, idx) => (
              <div
                key={p.userId}
                className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-xl bg-slate-950/60"
              >
                <span className="text-white font-semibold truncate flex items-center gap-1.5">
                  <span className="text-slate-400">#{idx + 1}</span>
                  <span>{p.avatarEmoji}</span>
                  <span className="truncate">{p.displayName}</span>
                  {p.userId === currentUserId && <span className="text-[10px] text-cyan-300">(You)</span>}
                </span>
                <span className="flex items-center gap-1.5 text-teal-300 font-extrabold shrink-0">
                  {state.winnerId === p.userId && <Trophy className="w-3.5 h-3.5 text-amber-400" />}
                  {p.score} <span className="text-[10px] text-slate-400 font-normal">({p.wordCount}w)</span>
                </span>
              </div>
            ))}
          </div>

          <div className="bg-slate-900/75 border border-white/10 rounded-2xl p-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
              Your Found Words ({state.myFoundWords.length})
            </div>
            {state.myFoundWords.length === 0 ? (
              <div className="text-xs text-slate-400">No words found yet — swipe or type!</div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {state.myFoundWords.map((fw) => (
                  <span
                    key={fw.word}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                      fw.hasBonus
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                        : 'bg-teal-500/15 border-teal-400/30 text-teal-200'
                    }`}
                  >
                    {fw.word} +{fw.points}
                    {fw.isFirst ? ' ★' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>

          {state.phase === 'finished' && state.missedWords.length > 0 && (
            <div className="bg-slate-900/75 border border-white/10 rounded-2xl p-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Missed Grid Words
              </div>
              <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
                {state.missedWords.map((w) => (
                  <span
                    key={w}
                    className="px-2 py-0.5 rounded bg-slate-950/70 border border-white/10 text-[10px] font-mono text-slate-300"
                  >
                    {w}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
