'use strict';
const { createRadioProfiles } = require('./radio/world-radio-profile.cjs');
const { createPcmLightProfiles } = require('./pcm/pcm-light-profile.cjs');

// Both players change the same Ultimate mixer and lighting fields. Hold a single
// queue across preview checks, journal writes, hardware changes and restoration.
function createAudioProfiles(
  radioStorage,
  lightStorage,
  { radioConnected = () => false, studioStorage, radioBusyError, onRadioError, onPcmError } = {}
) {
  let last = Promise.resolve();
  function coordinate(task) {
    const next = last.then(task);
    last = next.catch(() => {});
    return next;
  }
  const pcm = createPcmLightProfiles(lightStorage, {
    coordinate,
    onError: onPcmError,
    async canApply() {
      const radioBackup = await radioStorage.read();
      return !radioConnected() && !radioBackup?.sessionId && !(await studioStorage?.read());
    },
  });
  const radio = createRadioProfiles(radioStorage, {
    coordinate,
    onError: onRadioError,
    async canUseRadio(withLighting) {
      if (withLighting && (await studioStorage?.read()))
        throw Error('Beende zuerst das Licht im C64-Musikstudio.');
      if (pcm.isReserved() || (await lightStorage.read())) {
        throw radioBusyError?.() || Error('End the light profile in PCM/REU Studio first.');
      }
    },
  });
  async function canStartStudioLighting() {
    const backup = await radioStorage.read();
    const touchesLight = entry =>
      entry?.changes?.some(change => ['LED Strip Settings', 'Keyboard Lighting'].includes(change.category));
    return (
      !pcm.isReserved() &&
      !(await lightStorage.read()) &&
      !touchesLight(backup) &&
      !touchesLight(backup?.manual)
    );
  }
  return { pcm, radio, coordinate, canStartStudioLighting };
}

module.exports = { createAudioProfiles };
