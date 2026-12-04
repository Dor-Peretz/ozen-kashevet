import { OFFLINE } from '../offline';
import { useClock } from '../lib';
import type { Player } from '../usePlayer';

interface Props {
  player: Player;
  duration: number;
  onPrevFlag: () => void;
  onNextFlag: () => void;
  hasFlags: boolean;
  onSaveMoment: () => void;
}

const RATES = [1, 1.25, 1.5, 2];
const BOOSTS = [1, 2, 4];

export function Transport({ player, duration, onPrevFlag, onNextFlag, hasFlags, onSaveMoment }: Props) {
  const clock = useClock();
  return (
    <div className="transport">
      <div className="transport-group">
        <button className="icon-btn" onClick={onPrevFlag} disabled={!hasFlags} title="הסימון הקודם (P)">
          <Icon d="M6 5v14M19 5l-9 7 9 7z" />
        </button>
        <button className="icon-btn" onClick={() => player.seek(player.getTime() - 10)} title="10 שניות אחורה (←)">
          <span className="skip">10</span>
          <Icon d="M11 5 4 12l7 7M20 5l-7 7 7 7" />
        </button>
        <button className="play-btn" onClick={player.toggle} title="ניגון / עצירה (רווח)" aria-label={player.playing ? 'עצירה' : 'ניגון'}>
          {player.playing ? <Icon d="M8 5h3v14H8zM13 5h3v14h-3z" fill /> : <Icon d="M8 5v14l11-7z" fill />}
        </button>
        <button className="icon-btn" onClick={() => player.seek(player.getTime() + 10)} title="10 שניות קדימה (→)">
          <Icon d="m13 5 7 7-7 7M4 5l7 7-7 7" />
          <span className="skip">10</span>
        </button>
        <button className="icon-btn" onClick={onNextFlag} disabled={!hasFlags} title="הסימון הבא (N)">
          <Icon d="M18 5v14M5 5l9 7-9 7z" />
        </button>
      </div>

      <div className="clock">
        <span className="now">{clock(player.time)}</span>
        <span className="total"> / {clock(duration)}</span>
      </div>

      <div className="transport-group right">
        <button className="save-btn" onClick={onSaveMoment} title="שמירת הרגע הזה (M)">
          <Icon d="M6 4h12v17l-6-4-6 4z" /> שמירת רגע
        </button>
        <Segmented label="מהירות" options={RATES} value={player.rate} format={(v) => `${v}×`} onChange={player.setRate} />
        {/* Boost uses Web Audio, which a copy opened from a folder isn't allowed to use on its own files. */}
        {!OFFLINE && <Segmented label="הגברה" options={BOOSTS} value={player.boost} format={(v) => (v === 1 ? 'כבוי' : `${v}×`)} onChange={player.setBoost} />}
      </div>
    </div>
  );
}

function Segmented({ label, options, value, format, onChange }: { label: string; options: number[]; value: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      <span className="segmented-label">{label}</span>
      {options.map((o) => (
        <button key={o} className={o === value ? 'on' : ''} onClick={() => onChange(o)} aria-pressed={o === value}>
          {format(o)}
        </button>
      ))}
    </div>
  );
}

function Icon({ d, fill = false }: { d: string; fill?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
