function openPlayer() {
  const worker = new Worker('./sid-worker.mjs', { type: 'module' });
  let pending;
  worker.onmessage = ({ data }) => {
    if (data.error) pending?.reject(Error(data.error));
    else pending?.resolve(data);
    pending = null;
  };
  worker.onerror = event => {
    pending?.reject(Error(event.message || CommandI18n.text('Could not load the SID engine.')));
    pending = null;
  };
  return {
    request(message) {
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        worker.postMessage(message);
      });
    },
    close() {
      worker.terminate();
      pending?.reject(Error(CommandI18n.text('SID playback stopped.')));
      pending = null;
    },
  };
}

class SidAudio {
  #context;
  #gain;
  #analyser;
  #wave;
  #player;
  #generation = 0;
  #timer = null;
  #startedAt = null;
  #sources = new Set();

  setVolume(value) {
    if (!this.#gain) return;
    this.#gain.gain.setTargetAtTime(value, this.#context.currentTime, 0.02);
  }

  async ready(volume) {
    if (!this.#context) {
      this.#context = new AudioContext({ latencyHint: 'playback' });
      this.#gain = this.#context.createGain();
      this.#gain.gain.value = volume;
      this.#analyser = this.#context.createAnalyser();
      this.#analyser.fftSize = 256;
      this.#wave = new Float32Array(this.#analyser.fftSize);
      this.#gain.connect(this.#analyser);
      this.#analyser.connect(this.#context.destination);
    }
    await this.#context.resume();
    this.setVolume(volume);
  }

  readWaveform(target) {
    if (!this.#analyser || this.#context.state !== 'running') return false;
    this.#analyser.getFloatTimeDomainData(target);
    return true;
  }

  playbackSeconds() {
    return this.#startedAt === null ? 0 : Math.max(0,this.#context.currentTime-this.#startedAt);
  }

  readLevel() {
    if (!this.#analyser || this.#context.state !== 'running') return 0;
    this.#analyser.getFloatTimeDomainData(this.#wave);
    let power = 0;
    for (const sample of this.#wave) power += sample * sample;
    return Math.min(1, Math.sqrt(power / this.#wave.length) * 4);
  }

  dispose() {
    this.stop();
    if (this.#context) this.#context.close().catch(() => {});
    this.#context = this.#analyser = this.#gain = this.#wave = null;
  }

  stop() {
    this.#generation++;
    this.#startedAt = null;
    clearTimeout(this.#timer);
    for (const source of this.#sources) source.stop();
    this.#sources.clear();
    this.#player?.close();
    this.#player = null;
  }

  async play(bytes, song, volume, onError, roms) {
    this.stop();
    const generation = this.#generation;
    await this.ready(volume);
    if (this.#generation !== generation) return;
    const player = openPlayer();
    this.#player = player;
    try {
      const sampleRate = this.#context.sampleRate;
      await player.request({ action: 'load', bytes, song, sampleRate, roms });
      if (this.#generation !== generation) return;
      let next = this.#context.currentTime + 0.06;
      const pump = async () => {
        while (this.#generation === generation && next - this.#context.currentTime < 0.26) {
          const { pcm, channels } = await player.request({ action: 'render' });
          if (this.#generation !== generation) return;
          const length = Math.floor(pcm.length / channels);
          if (!length) throw Error(CommandI18n.text('The SID engine returned no audio for this file.'));
          const buffer = this.#context.createBuffer(channels, length, sampleRate);
          for (let ch = 0; ch < channels; ch++) {
            const output = buffer.getChannelData(ch);
            for (let frame = 0; frame < length; frame++) output[frame] = pcm[frame * channels + ch] / 32768;
          }
          const source = this.#context.createBufferSource();
          source.buffer = buffer;
          source.connect(this.#gain);
          source.onended = () => { this.#sources.delete(source); source.disconnect(); };
          this.#sources.add(source);
          next = Math.max(next, this.#context.currentTime + 0.015);
          source.start(next);
          if (this.#startedAt === null) this.#startedAt=next;
          next += buffer.duration;
        }
        if (this.#generation === generation) this.#timer = setTimeout(() => void pump().catch(error => {
          if (this.#generation !== generation) return;
          this.stop();
          onError(error);
        }), 40);
      };
      await pump();
    } catch (error) {
      if (this.#generation !== generation) return;
      this.stop();
      throw error;
    }
  }
}
