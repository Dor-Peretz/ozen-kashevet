export type Severity = 'high' | 'medium' | 'low';

export type FlagType =
  | 'danger'
  | 'yelling'
  | 'harsh'
  | 'crying'
  | 'bang'
  | 'name'
  | 'custom'
  | 'sound'
  | 'unclear'
  | 'silence';

export interface Flag {
  id: string;
  start: number;
  end: number;
  type: FlagType;
  severity: Severity;
  title: string;
  reason: string;
  quote?: string;
}

export interface Segment {
  start: number;
  end: number;
  text: string;
  /** 0..1 average token confidence from Whisper */
  conf: number;
  /** true when the segment is only a sound tag such as (צחוק) */
  sound?: boolean;
}

export interface Analysis {
  id: string;
  model: string;
  analyzedUntil: number;
  transcribed: boolean;
  claudeReviewed: boolean;
  segments: Segment[];
  flags: Flag[];
}

export interface Levels {
  perSecond: number;
  db: number[];
}

export interface RecordingMeta {
  id: string;
  name: string;
  duration: number;
  /** Flags not yet checked or dismissed, by severity. */
  flagCounts: Record<Severity, number> | null;
  totalFlags?: number;
  analyzedUntil: number;
  updatedAt: number;
  /** Share of the recording you listened to, 0..100 */
  heardPercent?: number;
  suspiciousCount?: number;
  /** When the recording started, set by you (ISO). The files carry no date. */
  recordedAt?: string | null;
  transcription?: TranscriptionStatus;
  /** Set on a day made by joining recordings: the recordings in it and where each starts. */
  sources?: RecordingSource[];
}

export interface RecordingSource {
  id: string;
  name: string;
  offset: number;
  duration: number;
}

/** Your marks in one recording, for the page that shows them all. */
export interface RecordingMarks {
  id: string;
  name: string;
  recordedAt: string | null;
  moments: Moment[];
  suspicious: Flag[];
}

export interface TranscriptionStatus {
  state: 'waiting' | 'running' | 'stopped' | 'failed' | 'done';
  /** 10-minute pieces done / total */
  done: number;
  total: number;
  updatedAt?: string;
}

/** reviewed = listened, fine; dismissed = not worth it; suspicious = listened and want to come back to it. */
export type ReviewState = 'reviewed' | 'dismissed' | 'suspicious';

/** A moment you saved yourself while listening. */
export type MomentTag = 'important' | 'recheck' | 'ok';

export interface Moment {
  id: string;
  time: number;
  note: string;
  tag?: MomentTag;
  createdAt: string;
}

export interface RecordingState {
  reviews: Record<string, ReviewState>;
  moments: Moment[];
  /** Where you stopped listening, in seconds. */
  lastPosition?: number;
  /** Parts you already listened to, as merged [start, end] ranges in seconds. */
  heard?: [number, number][];
}
