let audio: AudioContext | null = null;

/** Two soft synthesized notes: rising for a question, falling-then-up for "done". */
export function playChime(kind: 'question' | 'done'): void {
  try {
    audio = audio || new AudioContext();
    const notes = kind === 'question' ? [660, 880] : [784, 988, 1319];
    notes.forEach((f, i) => {
      const t = audio!.currentTime + i * 0.11;
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch { /* audio unavailable */ }
}
