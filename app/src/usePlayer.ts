import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Wraps one <audio> element. Canvases read the exact time through getTime() on every frame;
 * React state gets the time a few times a second, which is enough for text and lists.
 */
export function usePlayer(src: string) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  /** Where to pause automatically when playing a single moment. */
  const stopAtRef = useRef<number | null>(null);
  /** A jump requested before the audio was ready; applied once it can seek. */
  const pendingSeekRef = useRef<number | null>(null);
  const [stopAt, setStopAt] = useState<number | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(1);
  const [boost, setBoostState] = useState(1);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.src = src;
    audioRef.current = audio;
    setTime(0);
    setPlaying(false);
    const onTime = () => {
      if (stopAtRef.current !== null && audio.currentTime >= stopAtRef.current) {
        audio.pause();
        stopAtRef.current = null;
        setStopAt(null);
      }
      setTime(audio.currentTime);
    };
    const onReady = () => {
      if (pendingSeekRef.current !== null) {
        audio.currentTime = pendingSeekRef.current;
        pendingSeekRef.current = null;
      }
    };
    audio.addEventListener('loadedmetadata', onReady);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('seeked', onTime);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onPause);
    return () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      ctxRef.current?.close();
      ctxRef.current = null;
      gainRef.current = null;
      audioRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, src]);

  // Volume boost needs Web Audio; it is created on first use (browsers require a user gesture).
  const ensureGraph = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || ctxRef.current) return;
    const ctx = new AudioContext();
    const source = ctx.createMediaElementSource(audio);
    const gain = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.ratio.value = 20;
    source.connect(gain).connect(limiter).connect(ctx.destination);
    ctxRef.current = ctx;
    gainRef.current = gain;
  }, []);

  const setBoost = useCallback(
    (value: number) => {
      ensureGraph();
      if (gainRef.current) gainRef.current.gain.value = value;
      setBoostState(value);
    },
    [ensureGraph],
  );

  const getTime = useCallback(() => audioRef.current?.currentTime ?? 0, []);

  const clearStop = () => {
    stopAtRef.current = null;
    setStopAt(null);
  };

  const seekRaw = useCallback((t: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(0, Number.isFinite(audio.duration) ? Math.min(audio.duration, t) : t);
    if (audio.readyState < HTMLMediaElement.HAVE_METADATA) {
      pendingSeekRef.current = target;
    } else audio.currentTime = target;
    setTime(target);
  }, []);

  /** Manual jump: also cancels any automatic stop. */
  const seek = useCallback(
    (t: number) => {
      clearStop();
      seekRaw(t);
    },
    [seekRaw],
  );

  /** Play one moment and pause at its end. */
  const playRange = useCallback(
    (start: number, end: number) => {
      seekRaw(start);
      stopAtRef.current = end;
      setStopAt(end);
      ctxRef.current?.resume();
      void audioRef.current?.play();
    },
    [seekRaw],
  );

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (stopAtRef.current !== null && audio.currentTime >= stopAtRef.current - 0.3) clearStop();
      ctxRef.current?.resume();
      void audio.play();
    } else audio.pause();
  }, []);

  const play = useCallback(() => {
    ctxRef.current?.resume();
    void audioRef.current?.play();
  }, []);

  return { time, playing, rate, setRate: setRateState, boost, setBoost, getTime, seek, toggle, play, playRange, stopAt, clearStop: useCallback(clearStop, []) };
}

export type Player = ReturnType<typeof usePlayer>;
