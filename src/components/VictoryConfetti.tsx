import React, { useMemo } from 'react';

const CONFETTI_COLORS = ['#facc15', '#22d3ee', '#f43f5e', '#34d399', '#a855f7', '#fb923c'];

export const VictoryConfetti: React.FC<{ active: boolean }> = ({ active }) => {
  const pieces = useMemo(
    () =>
      Array.from({ length: 38 }, (_, i) => ({
        id: i,
        left: `${(i * 2.7 + (i % 5) * 3) % 98}%`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        delay: `${(i % 7) * 0.14}s`,
        duration: `${2.2 + (i % 5) * 0.35}s`,
        size: 7 + (i % 4) * 3,
      })),
    []
  );

  if (!active) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="animate-confetti absolute top-0 rounded-xs"
          style={{
            left: p.left,
            width: p.size,
            height: p.size * 0.55,
            backgroundColor: p.color,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
    </div>
  );
};
