import { useState } from 'react';

interface Props {
  title: string;
  editTitle: string;
  emptyText: string;
  hint: string;
  placeholder: string;
  /** chip colour: 'name' (purple) or 'word' (yellow) */
  tone: 'name' | 'word';
  words: string[];
  onSave: (words: string[]) => Promise<void>;
}

/** A small list you edit in the sidebar (your child's names, words to watch). Each entry gets flagged in transcripts. */
export function WordList({ title, editTitle, emptyText, hint, placeholder, tone, words, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>(words);
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

  const open = () => {
    setDraft(words);
    setInput('');
    setEditing(true);
  };

  const add = () => {
    if (split(input).length) setDraft((d) => [...new Set([...d, ...split(input)])]);
    setInput('');
  };

  const save = async () => {
    setSaving(true);
    await onSave([...new Set([...draft, ...split(input)])]);
    setSaving(false);
    setEditing(false);
  };

  if (!editing)
    return (
      <div className="child-card">
        <div className="child-head">
          <span>{title}</span>
          <button className="ghost" onClick={open}>
            {words.length ? 'עריכה' : 'הוספה'}
          </button>
        </div>
        {words.length ? (
          <div className="name-chips">
            {words.map((n) => (
              <span key={n} className={`name-chip ${tone}`}>
                {n}
              </span>
            ))}
          </div>
        ) : (
          <button className="child-empty" onClick={open}>
            {emptyText}
          </button>
        )}
      </div>
    );

  return (
    <div className="child-card editing">
      <div className="child-head">
        <span>{editTitle}</span>
      </div>
      <p className="child-hint">{hint}</p>
      {draft.length > 0 && (
        <div className="name-chips">
          {draft.map((n) => (
            <span key={n} className={`name-chip ${tone}`}>
              {n}
              <button aria-label={`הסרת ${n}`} onClick={() => setDraft((d) => d.filter((x) => x !== n))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="name-input">
        <input
          dir="auto"
          value={input}
          placeholder={placeholder}
          autoFocus
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          aria-label={placeholder}
        />
        <button className="ghost" onClick={add} disabled={!input.trim()}>
          הוספה
        </button>
      </div>
      <div className="child-actions">
        <button className="ghost" onClick={() => setEditing(false)} disabled={saving}>
          ביטול
        </button>
        <button className="soft" onClick={() => void save()} disabled={saving}>
          {saving ? 'מעדכן סימונים…' : 'שמירה'}
        </button>
      </div>
    </div>
  );
}
