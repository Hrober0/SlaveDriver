let audio: AudioContext | null = null;

/** Plays a synthesized crack sound: a very short noise burst through a high-pass filter. `vol` is 0..1. */
export function playCrack(vol: number): void {
  try {
    audio = audio || new AudioContext();
    const len = Math.floor(audio.sampleRate * 0.09);
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.exp(-i / (audio.sampleRate * 0.008));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = audio.createBufferSource();
    src.buffer = buf;
    const hp = audio.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1200;
    const gain = audio.createGain();
    gain.gain.value = 0.25 + vol * 0.75;
    src.connect(hp).connect(gain).connect(audio.destination);
    src.start();
  } catch { /* audio is not available */ }
}

/** Says `text` with a voice of random pitch. The new text stops the previous text. */
export function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.15 + Math.random() * 0.3;
    u.pitch = 0.8 + Math.random() * 0.8;
    speechSynthesis.speak(u);
  } catch { /* text-to-speech is not available (frequent on Linux without speech-dispatcher) */ }
}
