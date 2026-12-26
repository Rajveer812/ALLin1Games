import React, { useEffect, useRef, useState } from 'react';
import { Trophy, AlertTriangle, RotateCw, RotateCcw, Flame, Clock, Bot } from 'lucide-react';
import { UnoCard, UnoState } from '../types';
import { sound } from '../lib/sound';

const COLOR_STYLES: Record<string, { bg: string; border: string; pill: string; label: string }> = {
  red: { bg: 'from-rose-500 to-red-700', border: 'border-rose-300/60', pill: 'bg-rose-500', label: 'Red' },
  yellow: { bg: 'from-amber-400 to-yellow-600', border: 'border-amber-200/70', pill: 'bg-amber-400', label: 'Yellow' },
  green: { bg: 'from-emerald-500 to-green-700', border: 'border-emerald-300/60', pill: 'bg-emerald-500', label: 'Green' },
  blue: { bg: 'from-sky-500 to-blue-700', border: 'border-sky-300/60', pill: 'bg-sky-500', label: 'Blue' },
  wild: {
    bg: 'from-fuchsia-600 via-indigo-600 to-amber-500',
    border: 'border-white/70',
    pill: 'bg-purple-500',
    label: 'Wild',
  },
};

function formatCardValue(val: string) {
  if (val === 'skip') return '⊘';
  if (val === 'reverse') return '⇄';
  if (val === 'draw2') return '+2';
  if (val === 'wild') return '🌈';
  if (val === 'wild4') return '+4';
  return val;
}

function formatCardSubtitle(val: string) {
  if (val === 'skip') return 'SKIP';
  if (val === 'reverse') return 'REVERSE';
  if (val === 'draw2') return 'DRAW 2';
  if (val === 'wild') return 'WILD';
  if (val === 'wild4') return 'WILD +4';
  return '';
}

interface UnoBoardProps {
  state: UnoState;
  currentUserId: number;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export const UnoBoard: React.FC<UnoBoardProps> = ({ state, currentUserId, onAction }) => {
  const [pendingWildCard, setPendingWildCard] = useState<UnoCard | null>(null);
  const [turnSecLeft, setTurnSecLeft] = useState<number | null>(null);
  const [unoFlashName, setUnoFlashName] = useState<string | null>(null);
  const prevTopIdRef = useRef<string>(state.topCard?.id);
  const prevPhaseRef = useRef<string>(state.phase);
  const prevUnoCountRef = useRef<number>(state.unoCalledUserIds.length);

  useEffect(() => {
    if (state.topCard?.id && state.topCard.id !== prevTopIdRef.current) {
      sound.playUnoCard();
    }
    prevTopIdRef.current = state.topCard?.id;
  }, [state.topCard?.id]);

  useEffect(() => {
    if (state.unoCalledUserIds.length > prevUnoCountRef.current) {
      const lastUid = state.unoCalledUserIds[state.unoCalledUserIds.length - 1];
      const caller = state.players.find((p) => p.userId === lastUid);
      if (caller) {
        sound.playUnoShout();
        setUnoFlashName(caller.displayName);
        const t = setTimeout(() => setUnoFlashName(null), 2000);
        prevUnoCountRef.current = state.unoCalledUserIds.length;
        return () => clearTimeout(t);
      }
    }
    prevUnoCountRef.current = state.unoCalledUserIds.length;
  }, [state.unoCalledUserIds, state.players]);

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
  const currentPlayer = state.players.find((p) => p.userId === state.turnUserId);
  const winner = state.players.find((p) => p.userId === state.winnerId);
  const myPlayer = state.players.find((p) => p.userId === currentUserId);
  const canCallUno =
    state.phase === 'playing' &&
    myPlayer &&
    myPlayer.cardCount <= 2 &&
    !state.unoCalledUserIds.includes(currentUserId);
  const canCatchUno =
    state.phase === 'playing' &&
    state.unoVulnerableUserId &&
    state.unoVulnerableUserId !== currentUserId;

  const handleCardClick = (card: UnoCard) => {
    if (!isMyTurn || !card.playable || state.phase !== 'playing') return;
    if (card.color === 'wild') {
      setPendingWildCard(card);
    } else {
      onAction('play_card', { cardId: card.id });
    }
  };

  const renderCard = (card: UnoCard, interactive = false, large = false) => {
    const style = COLOR_STYLES[card.color];
    const display = formatCardValue(card.value);
    const sub = formatCardSubtitle(card.value);

    return (
      <button
        key={card.id}
        type="button"
        disabled={interactive && !card.playable}
        onClick={() => interactive && handleCardClick(card)}
        className={`relative rounded-2xl bg-gradient-to-br ${style.bg} border-2 ${style.border} flex flex-col items-center justify-center shadow-xl select-none transition-all ${
          large ? 'w-22 h-32 sm:w-24 sm:h-36' : 'w-16 h-24 sm:w-20 sm:h-28 shrink-0'
        } ${
          interactive
            ? card.playable
              ? 'cursor-pointer hover:-translate-y-3 ring-2 ring-white shadow-indigo-500/30'
              : 'opacity-50 cursor-not-allowed grayscale-[25%]'
            : ''
        }`}
      >
        <span className="absolute top-1.5 left-2 text-[11px] font-extrabold text-white/90">
          {display}
        </span>
        <div className="w-10 h-14 sm:w-12 sm:h-16 rounded-full bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/25">
          <span className={`${large ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'} font-black text-white drop-shadow`}>
            {display}
          </span>
        </div>
        {sub && (
          <span className="absolute bottom-1.5 text-[9px] font-extrabold tracking-wider text-white/95">
            {sub}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2.5 sm:gap-3">
      {/* Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-white/10 rounded-2xl px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          {state.direction === 1 ? (
            <RotateCw className="w-5 h-5 text-cyan-400" />
          ) : (
            <RotateCcw className="w-5 h-5 text-amber-400" />
          )}
          <div>
            <div className="text-sm font-bold text-white">
              {state.phase === 'finished'
                ? `🏆 ${winner?.displayName} Wins UNO!`
                : isMyTurn
                  ? 'Your Turn — Play a matching card or Draw!'
                  : `${currentPlayer?.displayName}'s Turn`}
            </div>
            <div className="text-xs text-slate-300">{state.lastEvent}</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {turnSecLeft !== null && state.phase === 'playing' && (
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
          {canCatchUno && (
            <button
              type="button"
              onClick={() => onAction('catch_uno')}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-lg animate-bounce cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              CATCH UNO! (+2)
            </button>
          )}
          {canCallUno && (
            <button
              type="button"
              onClick={() => {
                sound.playUnoShout();
                onAction('call_uno');
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-white font-black text-xs flex items-center gap-1.5 shadow-lg animate-pulse cursor-pointer"
            >
              <Flame className="w-4 h-4" />
              SHOUT UNO!
            </button>
          )}
        </div>
      </div>

      {/* Opponents / All Players Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {state.players.map((p) => {
          const active = p.userId === state.turnUserId && state.phase === 'playing';
          return (
            <div
              key={p.userId}
              className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition ${
                active
                  ? 'bg-slate-800/95 border-amber-400 shadow-lg'
                  : 'bg-slate-900/70 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-sm shrink-0"
                  style={{ backgroundColor: p.avatarColor }}
                >
                  {p.avatarEmoji}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                    {p.displayName} {p.userId === currentUserId ? '(You)' : ''}
                    {p.isBot && <Bot className="w-3 h-3 text-cyan-300 shrink-0" />}
                  </div>
                  <div className="text-[11px] text-slate-400">{p.cardCount} cards</div>
                </div>
              </div>
              {p.saidUno && p.cardCount === 1 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                  UNO!
                </span>
              )}
              {state.winnerId === p.userId && <Trophy className="w-4 h-4 text-amber-400 shrink-0" />}
            </div>
          );
        })}
      </div>

      {/* Center Table: Draw Pile + Discard Pile + Active Color */}
      <div className="relative rounded-3xl bg-slate-900/65 border border-white/10 p-3 sm:p-4 flex flex-wrap items-center justify-center gap-6 sm:gap-8 min-h-[155px]">
        {unoFlashName && (
          <div className="absolute top-2.5 inset-x-0 flex justify-center pointer-events-none z-10">
            <span className="px-4 py-1 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-white font-black text-xs shadow-lg animate-pop-in">
              🔥 {unoFlashName} SHOUTED UNO!
            </span>
          </div>
        )}
        {/* Draw Pile */}
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            disabled={!isMyTurn || state.drewThisTurn || state.phase !== 'playing'}
            onClick={() => onAction('draw_card')}
            className={`w-22 h-32 sm:w-24 sm:h-36 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 border-2 border-white/25 flex flex-col items-center justify-center shadow-2xl transition ${
              isMyTurn && !state.drewThisTurn && state.phase === 'playing'
                ? 'cursor-pointer hover:-translate-y-1 ring-2 ring-cyan-400/70'
                : 'opacity-70 cursor-not-allowed'
            }`}
          >
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-rose-600/90 flex items-center justify-center border-2 border-amber-300 -rotate-12 shadow">
              <span className="font-black text-amber-300 text-base sm:text-lg">UNO</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-300 mt-2 font-semibold">
              {isMyTurn && !state.drewThisTurn ? 'Click to Draw' : `${state.deckCount} left`}
            </span>
          </button>

          {isMyTurn && state.drewThisTurn && state.phase === 'playing' && (
            <button
              type="button"
              onClick={() => onAction('pass_turn')}
              className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer"
            >
              Pass Turn
            </button>
          )}
        </div>

        {/* Active Color Indicator */}
        <div className="flex flex-col items-center gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Color
          </div>
          <div
            className={`w-12 h-12 rounded-2xl ${COLOR_STYLES[state.activeColor].pill} ring-4 ring-white/20 shadow-lg`}
          />
          <div className="text-xs font-bold text-white uppercase">{state.activeColor}</div>
        </div>

        {/* Discard Pile */}
        <div key={state.topCard.id} className="flex flex-col items-center gap-2 animate-pop-in">
          {renderCard(state.topCard, false, true)}
          <span className="text-[11px] text-slate-400 font-semibold">Top Card</span>
        </div>
      </div>

      {/* Player's Hand */}
      <div className="rounded-3xl bg-slate-950/80 border border-white/10 p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Your Hand ({state.myHand.length} cards)
          </span>
          {isMyTurn && state.phase === 'playing' && (
            <span className="text-xs font-semibold text-emerald-300">
              Highlighted cards are playable
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 overflow-x-auto pb-2 pt-3 px-1">
          {state.myHand.map((card) => renderCard(card, true, false))}
        </div>
      </div>

      {/* Wild Color Picker Modal */}
      {pendingWildCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-white/15 rounded-3xl p-6 max-w-xs w-full text-center space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Choose Next Color</h3>
            <div className="grid grid-cols-2 gap-3">
              {(['red', 'yellow', 'green', 'blue'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => {
                    onAction('play_card', { cardId: pendingWildCard.id, chosenColor: col });
                    setPendingWildCard(null);
                  }}
                  className={`py-4 rounded-2xl font-extrabold text-white uppercase text-sm bg-gradient-to-br ${COLOR_STYLES[col].bg} hover:scale-105 transition shadow-lg cursor-pointer`}
                >
                  {col}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingWildCard(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
