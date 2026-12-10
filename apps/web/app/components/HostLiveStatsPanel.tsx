'use client';

import { useState } from 'react';
import type { HostLiveStatsPayload } from '@blindtest/shared';
import { useI18n } from '@/app/store/languageStore';

interface HostLiveStatsPanelProps {
  stats: HostLiveStatsPayload | null;
  roundDurationSec?: number;
  currentRound?: number;
  hideCurrentRoundTitle?: boolean;
}

function formatSec(seconds: number | null, locale: 'fr' | 'en'): string {
  if (seconds === null) return '—';
  const formatted = seconds.toFixed(1);
  return `${locale === 'fr' ? formatted.replace('.', ',') : formatted} s`;
}

export default function HostLiveStatsPanel({
  stats,
  roundDurationSec = 30,
  currentRound,
  hideCurrentRoundTitle = false,
}: HostLiveStatsPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { locale, t } = useI18n();

  if (!stats || (stats.players.length === 0 && stats.tracks.length === 0)) {
    return null;
  }

  return (
    <section className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">📊</span>
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-white uppercase tracking-wider">
              {t('stats.title')}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t('stats.subtitle')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          {collapsed ? t('stats.show') : t('stats.hide')}
        </button>
      </div>

      {!collapsed && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Temps moyen de réponse par joueur */}
          <div className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {t('stats.avgByPlayer')}
            </h3>

            {stats.players.length === 0 ? (
              <p className="text-xs text-zinc-400 italic">{t('stats.noPlayers')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.players.map((player) => {
                  const speedRatio =
                    player.averageResponseTimeSec !== null
                      ? Math.max(
                          8,
                          Math.min(
                            100,
                            Math.round(
                              (1 - player.averageResponseTimeSec / Math.max(1, roundDurationSec)) *
                                100,
                            ),
                          ),
                        )
                      : 0;

                  return (
                    <li
                      key={player.playerId}
                      className="flex flex-col gap-1 p-2 rounded-md bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {player.teamColor && (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: player.teamColor }}
                            />
                          )}
                          <span className="font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                            {player.playerName}
                          </span>
                          <span className="text-zinc-400 shrink-0">
                            ({t(player.correctAnswers > 1 ? 'stats.foundPlural' : 'stats.found', { n: player.correctAnswers })})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono">
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            {formatSec(player.averageResponseTimeSec, locale)}
                          </span>
                          {player.fastestResponseTimeSec !== null && (
                            <span
                              className="text-[11px] text-zinc-400"
                              title={t('stats.fastestTitle')}
                            >
                              ⚡ {formatSec(player.fastestResponseTimeSec, locale)}
                            </span>
                          )}
                        </div>
                      </div>
                      {player.averageResponseTimeSec !== null && (
                        <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                            style={{ width: `${speedRatio}%` }}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Taux de réussite par morceau */}
          <div className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {t('stats.successByTrack')}
            </h3>

            {stats.tracks.length === 0 ? (
              <p className="text-xs text-zinc-400 italic">
                {t('stats.waitingFirstRound')}
              </p>
            ) : (
              <ul className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-1">
                {stats.tracks.map((track) => {
                  const isHiddenCurrentTrack =
                    hideCurrentRoundTitle &&
                    currentRound !== undefined &&
                    track.round === currentRound;
                  const barColor =
                    track.successRate >= 70
                      ? 'bg-emerald-500'
                      : track.successRate >= 40
                        ? 'bg-amber-500'
                        : 'bg-rose-500';
                  const badgeColor =
                    track.successRate >= 70
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : track.successRate >= 40
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';

                  return (
                    <li
                      key={track.round}
                      className="flex flex-col gap-1.5 p-2 rounded-md bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-zinc-800 dark:text-zinc-100 truncate block">
                            #{track.round} ·{' '}
                            {isHiddenCurrentTrack ? (
                              <span className="italic text-zinc-400 font-normal">
                                {t('stats.currentTrackHidden')}
                              </span>
                            ) : (
                              track.trackTitle
                            )}
                          </span>
                          {!isHiddenCurrentTrack && track.trackAuthor && (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate block">
                              {track.trackAuthor}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                            {track.foundCount}/{track.totalEligiblePlayers}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold font-mono ${badgeColor}`}
                          >
                            {track.successRate}%
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${track.successRate}%` }}
                          />
                        </div>
                        {track.averageResponseTimeSec !== null && (
                          <span className="text-[11px] text-zinc-400 font-mono shrink-0">
                            {t('stats.avgPrefix')} {formatSec(track.averageResponseTimeSec, locale)}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
