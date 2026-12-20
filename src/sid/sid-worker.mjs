import { SidAudioEngine } from './sid-engine/index.js';

let engine;
globalThis.onmessage = async ({ data }) => {
  try {
    if (data.action === 'load') {
      engine = new SidAudioEngine({ engine: 'residfp', sampleRate: data.sampleRate, stereo: true });
      if (data.roms) await engine.setSystemROMs(data.roms.kernal, data.roms.basic, data.roms.chargen);
      await engine.loadSidBuffer(new Uint8Array(data.bytes), data.song - 1);
      postMessage({ ready: true });
      return;
    }
    const pcm = await engine.renderFrames(4096);
    postMessage({ pcm, channels: engine.getChannels() }, [pcm.buffer]);
  } catch (error) {
    postMessage({ error: error.message || String(error) });
  }
};
