'use client';

import { useState } from 'react';
import { ClientEvents, LIVE_REACTION_EMOJIS } from '@blindtest/shared';
import { useSocketStore } from '@/app/store/socketStore';
import { useI18n } from '@/app/store/languageStore';

interface ReactionBarProps {
  gameCode: string;
}

const LOCAL_COOLDOWN_MS = 450;

export default function ReactionBar({ gameCode }: ReactionBarProps) {
  const { socket, isConnected } = useSocketStore();
  const { t } = useI18n();
  const [cooldown, setCooldown] = useState(false);
  const [lastEmoji, setLastEmoji] = useState<string | null>(null);

  function sendReaction(emoji: string) {
    if (!socket || !isConnected || !gameCode || cooldown) return;

    socket.emit(ClientEvents.SEND_REACTION, {
      gameCode,
      emoji,
    });

    setLastEmoji(emoji);
    setCooldown(true);
    setTimeout(() => {
      setCooldown(false);
    }, LOCAL_COOLDOWN_MS);
    setTimeout(() => {
      setLastEmoji((current) => (current === emoji ? null : current));
    }, 300);
  }

  return (
    <div className="w-full pt-3 border-t border-zinc-200 dark:border-zinc-800">
      <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500 text-center mb-2">
        {t('reactions.title')}
      </p>
      <div className="flex items-center justify-center flex-wrap gap-1.5">
        {LIVE_REACTION_EMOJIS.map((emoji) => {
          const isPopping = lastEmoji === emoji;
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => sendReaction(emoji)}
              disabled={!isConnected || cooldown}
              aria-label={t('reactions.ariaSend', { emoji })}
              className={`w-10 h-10 rounded-full flex items-center justify-center text-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 border border-zinc-200 dark:border-zinc-700 transition-transform cursor-pointer select-none disabled:opacity-60 ${
                isPopping ? 'scale-125 ring-2 ring-indigo-500' : 'active:scale-90'
              }`}
            >
              {emoji}
            </button>
          );
        })}
      </div>
    </div>
  );
}
