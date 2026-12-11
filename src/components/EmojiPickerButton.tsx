import React, { useState, useRef, useEffect } from 'react';
import { Smile } from 'lucide-react';

const EMOJI_GROUPS = [
  {
    label: 'Reactions',
    emojis: ['😂', '🔥', '🎉', '👏', '🥳', '😎', '🤩', '😱', '💀', '😭', '❤️', '💯'],
  },
  {
    label: 'Games',
    emojis: ['🎲', '🎨', '🃏', '🎱', '🏆', '👑', '⚡', '🚀', '🎯', '🤝', '👀', '💣'],
  },
  {
    label: 'Faces',
    emojis: ['😀', '😜', '🤪', '😇', '🤔', '😤', '🤯', '🥶', '🤡', '👻', '👍', '👎'],
  },
];

interface EmojiPickerButtonProps {
  onSelect: (emoji: string) => void;
  align?: 'left' | 'right';
}

export const EmojiPickerButton: React.FC<EmojiPickerButtonProps> = ({
  onSelect,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-amber-300 transition cursor-pointer"
        title="Insert emoji"
      >
        <Smile className="w-4 h-4" />
      </button>

      {open && (
        <div
          className={`absolute bottom-11 ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-50 w-64 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-white/10 shadow-2xl p-3 space-y-2.5`}
        >
          {EMOJI_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                {group.label}
              </div>
              <div className="grid grid-cols-6 gap-1">
                {group.emojis.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      onSelect(em);
                      setOpen(false);
                    }}
                    className="text-lg p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
