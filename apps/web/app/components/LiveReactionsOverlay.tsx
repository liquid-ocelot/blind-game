'use client';

import { useEffect, useState } from 'react';
import { ServerEvents, type ReactionReceivedPayload } from '@blindtest/shared';
import { useSocketStore } from '@/app/store/socketStore';

interface FloatingReaction extends ReactionReceivedPayload {
  leftPercent: number;
  swayPx: number;
}

const REACTION_LIFETIME_MS = 3100;
const MAX_VISIBLE_REACTIONS = 30;

export default function LiveReactionsOverlay() {
  const { socket } = useSocketStore();
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  useEffect(() => {
    if (!socket) return;

    const onReaction = (payload: ReactionReceivedPayload) => {
      const floating: FloatingReaction = {
        ...payload,
        leftPercent: 10 + Math.random() * 80,
        swayPx: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.round(Math.random() * 18)),
      };

      setReactions((prev) => [...prev.slice(-(MAX_VISIBLE_REACTIONS - 1)), floating]);

      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== floating.id));
      }, REACTION_LIFETIME_MS);
    };

    socket.on(ServerEvents.REACTION_RECEIVED, onReaction);
    return () => {
      socket.off(ServerEvents.REACTION_RECEIVED, onReaction);
    };
  }, [socket]);

  if (reactions.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-50"
    >
      {reactions.map((reaction) => (
        <div
          key={reaction.id}
          className="absolute bottom-6 flex flex-col items-center gap-1 animate-reaction-float"
          style={
            {
              left: `${reaction.leftPercent}%`,
              '--sway': `${reaction.swayPx}px`,
            } as React.CSSProperties
          }
        >
          <span className="text-4xl sm:text-5xl drop-shadow-md leading-none">
            {reaction.emoji}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/90 dark:bg-zinc-900/90 text-zinc-800 dark:text-zinc-100 shadow-sm border border-zinc-200/80 dark:border-zinc-700/80 max-w-[140px] truncate">
            {reaction.teamColor && (
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: reaction.teamColor }}
              />
            )}
            <span className="truncate">{reaction.playerName}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
