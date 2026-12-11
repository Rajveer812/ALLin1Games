import React, { useState, useRef, useEffect } from 'react';
import { Send } from 'lucide-react';
import { ChatMessage } from '../types';
import { EmojiPickerButton } from './EmojiPickerButton';

const QUICK_REACTIONS = ['🔥', '😂', '🎉', '👏', '😱', '💀', '❤️', '🥳'];

interface RoomChatPanelProps {
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  onSendReaction: (emoji: string) => void;
  isScribblGuessing?: boolean;
  isScribblDrawer?: boolean;
}

export const RoomChatPanel: React.FC<RoomChatPanelProps> = ({
  messages,
  onSendMessage,
  onSendReaction,
  isScribblGuessing = false,
  isScribblDrawer = false,
}) => {
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendMessage(text.trim());
    setText('');
  };

  return (
    <div className="flex flex-col h-full bg-slate-900/75 border border-white/10 rounded-3xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <span className="text-sm font-bold text-white">
          {isScribblGuessing ? 'Guesses & Squad Chat' : 'Squad Chat'}
        </span>
        <span className="text-[11px] text-slate-400">Live</span>
      </div>

      {/* Quick Emoji Reactions */}
      <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-1 bg-slate-950/40">
        {QUICK_REACTIONS.map((em) => (
          <button
            key={em}
            type="button"
            onClick={() => onSendReaction(em)}
            className="text-base hover:scale-125 active:scale-95 transition p-1 rounded-lg hover:bg-white/10 cursor-pointer"
            title={`React ${em}`}
          >
            {em}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[220px]">
        {messages.map((m) => {
          if (m.type === 'system') {
            return (
              <div key={m.id} className="text-center text-[11px] text-slate-400 py-0.5">
                {m.text}
              </div>
            );
          }
          if (m.type === 'success') {
            return (
              <div
                key={m.id}
                className="text-xs font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-1.5"
              >
                {m.text}
              </div>
            );
          }
          if (m.type === 'close') {
            return (
              <div
                key={m.id}
                className="text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-1.5"
              >
                {m.text}
              </div>
            );
          }
          if (m.type === 'guessed_chat') {
            return (
              <div key={m.id} className="text-xs text-emerald-300/90 px-2 py-1 rounded-lg bg-emerald-950/40">
                <span className="font-semibold">{m.avatarEmoji} {m.senderName}:</span> {m.text}
              </div>
            );
          }
          return (
            <div key={m.id} className="flex items-start gap-2 text-sm">
              <div
                className="w-6 h-6 rounded-lg flex items-center justify-center text-xs shrink-0 mt-0.5"
                style={{ backgroundColor: m.avatarColor || '#475569' }}
              >
                {m.avatarEmoji || '👤'}
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-indigo-300 text-xs mr-1.5">{m.senderName}</span>
                <span className="text-slate-100 text-xs break-words">{m.text}</span>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-2.5 border-t border-white/10 flex items-center gap-1.5">
        <EmojiPickerButton onSelect={(em) => setText((prev) => `${prev}${em}`)} />
        <input
          type="text"
          value={text}
          disabled={isScribblDrawer}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            isScribblDrawer
              ? "You're drawing — no guessing!"
              : isScribblGuessing
                ? 'Type your guess here...'
                : 'Chat with squad...'
          }
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950/80 border border-white/10 text-xs text-white focus:border-indigo-400 outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isScribblDrawer}
          className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
