import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  CalendarCheck2,
  Check,
  Crown,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import { haptic } from '../telegram';
import type { DatePollData } from '../types';
import { Avatar } from './Avatar';

const PLACEHOLDERS = [
  'Например, 25 декабря, 19:00',
  'Например, 27 декабря, 18:00',
  'Например, 30 декабря, 20:00',
  'Ещё один вариант даты...',
  'Ещё один вариант даты...',
  'Ещё один вариант даты...',
];

function buildInitialSlots(labels: string[]): string[] {
  if (labels.length === 0) return ['', '', ''];
  if (labels.length < 3) {
    return [...labels, ...Array.from({ length: 3 - labels.length }, () => '')];
  }
  return [...labels];
}

export function DatePollEditor({
  roomId,
  initialOptions,
  onSaved,
  onCancel,
  onToast,
  compact = false,
}: {
  roomId: string;
  initialOptions: string[];
  onSaved: () => Promise<void>;
  onCancel?: () => void;
  onToast: (msg: string) => void;
  compact?: boolean;
}) {
  const [slots, setSlots] = useState<string[]>(() => buildInitialSlots(initialOptions));
  const [saving, setSaving] = useState(false);

  const optionsKey = initialOptions.join('\u0000');
  useEffect(() => {
    setSlots(buildInitialSlots(initialOptions));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, optionsKey]);

  const handleChange = (idx: number, val: string) => {
    setSlots((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const handleAddSlot = () => {
    if (slots.length >= 6) return;
    haptic('light');
    setSlots((prev) => [...prev, '']);
  };

  const handleRemoveSlot = (idx: number) => {
    haptic('light');
    setSlots((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length === 0 ? [''] : next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const cleaned = slots.map((s) => s.trim()).filter(Boolean);
    setSaving(true);
    haptic('light');
    try {
      await api.updateDatePoll(roomId, cleaned);
      haptic('success');
      onToast(
        cleaned.length > 0
          ? 'Варианты дат сохранены 📅'
          : 'Голосование за дату очищено'
      );
      await onSaved();
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось сохранить варианты дат');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      <div className="space-y-2">
        {slots.map((value, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={60}
              value={value}
              onChange={(e) => handleChange(idx, e.target.value)}
              placeholder={PLACEHOLDERS[idx] ?? 'Вариант даты...'}
              className={`w-full rounded-xl border border-white/12 bg-black/25 px-3 text-amber-50 placeholder-amber-100/35 focus:border-amber-400/60 focus:outline-none ${
                compact ? 'py-2 text-xs' : 'py-2.5 text-sm'
              }`}
            />
            {slots.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveSlot(idx)}
                className="shrink-0 rounded-xl p-2 text-rose-300/75 transition hover:bg-rose-500/15 hover:text-rose-200"
                title="Убрать вариант"
                aria-label="Убрать вариант"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {slots.length < 6 && (
        <button
          type="button"
          onClick={handleAddSlot}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-300/30 bg-white/4 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-400/10"
        >
          <Plus className="h-3.5 w-3.5" />
          Добавить дату ({slots.length}/6)
        </button>
      )}

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="btn-gold flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs disabled:opacity-45"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Сохраняем...' : 'Сохранить варианты'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-2xl bg-white/8 px-3.5 py-2.5 text-xs font-medium text-amber-100/80 transition hover:bg-white/14"
          >
            Отмена
          </button>
        )}
      </div>
    </form>
  );
}

export function DatePollCard({
  roomId,
  isOwner,
  exchangeDate,
  datePoll,
  onRefresh,
  onToast,
}: {
  roomId: string;
  isOwner: boolean;
  exchangeDate: string;
  datePoll: DatePollData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [votingId, setVotingId] = useState<number | null>(null);
  const [approvingLabel, setApprovingLabel] = useState<string | null>(null);

  const hasOptions = datePoll.options.length > 0;

  if (!hasOptions && !isOwner) {
    return null;
  }

  const maxVotes = hasOptions
    ? Math.max(0, ...datePoll.options.map((o) => o.voteCount))
    : 0;

  const handleToggleVote = async (optionId: number) => {
    if (votingId !== null) return;
    setVotingId(optionId);
    haptic('light');
    try {
      await api.toggleDateVote(roomId, optionId);
      haptic('select');
      await onRefresh();
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось сохранить голос');
    } finally {
      setVotingId(null);
    }
  };

  const handleApproveDate = async (label: string) => {
    if (approvingLabel !== null) return;
    setApprovingLabel(label);
    haptic('medium');
    try {
      await api.updateRoom(roomId, { exchangeDate: label });
      haptic('success');
      onToast(`Дата обмена утверждена: ${label} 📅`);
      await onRefresh();
    } catch (err) {
      haptic('error');
      onToast(err instanceof Error ? err.message : 'Не удалось утвердить дату');
    } finally {
      setApprovingLabel(null);
    }
  };

  return (
    <div className="glass-card rounded-3xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-amber-50">📅 Голосование за дату</h2>
        </div>

        <div className="flex items-center gap-1.5">
          {hasOptions && (
            <span className="rounded-full border border-amber-300/20 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-200">
              Проголосовали: {datePoll.totalVoters} из {datePoll.totalParticipants}
            </span>
          )}
          {isOwner && hasOptions && (
            <button
              type="button"
              onClick={() => {
                haptic('light');
                setEditing((prev) => !prev);
              }}
              className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                editing
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white/10 text-amber-100/85 hover:bg-white/15'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              Настроить даты
            </button>
          )}
        </div>
      </div>

      {!hasOptions ? (
        <div className="mt-3 space-y-3">
          <p className="text-xs leading-relaxed text-amber-100/70">
            Добавьте 3 или больше вариантов даты, чтобы все участники могли отметить удобные дни.
          </p>
          <DatePollEditor
            roomId={roomId}
            initialOptions={[]}
            onSaved={async () => {
              setEditing(false);
              await onRefresh();
            }}
            onToast={onToast}
            compact
          />
        </div>
      ) : editing && isOwner ? (
        <div className="mt-3 space-y-2">
          <p className="text-[11px] text-amber-100/60">
            Голоса за неизменённые даты сохранятся автоматически.
          </p>
          <DatePollEditor
            roomId={roomId}
            initialOptions={datePoll.options.map((o) => o.label)}
            onSaved={async () => {
              setEditing(false);
              await onRefresh();
            }}
            onCancel={() => setEditing(false)}
            onToast={onToast}
            compact
          />
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <p className="text-[11px] text-amber-100/60">
            Можно выбрать несколько подходящих дат — прогресс виден всем участникам.
          </p>

          {datePoll.options.map((opt) => {
            const isLeader = maxVotes > 0 && opt.voteCount === maxVotes;
            const isApproved =
              exchangeDate.trim().length > 0 && exchangeDate.trim() === opt.label;
            const isBusy = votingId === opt.id;

            return (
              <div
                key={opt.id}
                className={`rounded-2xl border p-3 transition ${
                  isLeader
                    ? 'border-amber-300/45 bg-gradient-to-br from-amber-400/14 to-orange-500/8 shadow-[0_0_24px_-10px_rgba(251,191,36,0.45)]'
                    : opt.votedByMe
                      ? 'border-emerald-300/35 bg-emerald-400/8'
                      : 'border-white/10 bg-black/20'
                }`}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleToggleVote(opt.id)}
                  className="w-full text-left disabled:opacity-65"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          opt.votedByMe
                            ? 'border-amber-300 bg-amber-400 text-slate-950'
                            : 'border-white/25 bg-white/5 text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-amber-50">{opt.label}</span>
                          {isLeader && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                              <Crown className="h-2.5 w-2.5" />
                              Лидер
                            </span>
                          )}
                          {isApproved && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                              <CalendarCheck2 className="h-2.5 w-2.5" />
                              Утверждено
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 text-xs font-bold tabular-nums ${
                        isLeader ? 'text-amber-300' : 'text-amber-100/80'
                      }`}
                    >
                      {opt.voteCount} ({opt.percent}%)
                    </span>
                  </div>

                  {/* Animated Progress Bar */}
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={false}
                      animate={{ width: `${opt.percent}%` }}
                      transition={{ type: 'spring', stiffness: 220, damping: 28 }}
                      className={`h-full rounded-full ${
                        isLeader
                          ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400'
                          : opt.votedByMe
                            ? 'bg-gradient-to-r from-emerald-300 to-teal-400'
                            : 'bg-gradient-to-r from-amber-200/60 to-amber-300/70'
                      }`}
                    />
                  </div>
                </button>

                {/* Voters & Owner Approve Action */}
                {(opt.voters.length > 0 || (isOwner && !isApproved)) && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    {opt.voters.length > 0 ? (
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <div className="flex -space-x-2">
                          {opt.voters.slice(0, 6).map((voter) => (
                            <div key={voter.id} className="scale-75 origin-left">
                              <Avatar user={voter} size="sm" />
                            </div>
                          ))}
                        </div>
                        <span className="truncate text-[11px] text-amber-100/65">
                          {opt.voters.map((v) => v.firstName).join(', ')}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-amber-100/40">Пока без голосов</span>
                    )}

                    {isOwner && !isApproved && (
                      <button
                        type="button"
                        disabled={approvingLabel !== null}
                        onClick={() => handleApproveDate(opt.label)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-amber-300/30 bg-amber-400/12 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/22 disabled:opacity-45"
                      >
                        <CalendarCheck2 className="h-3 w-3" />
                        {approvingLabel === opt.label ? 'Сохраняем...' : 'Утвердить дату'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
