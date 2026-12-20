'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Readable, Writable } = require('node:stream');
const {
  ftpHostFromConfig,
  resolveLocalHost,
  lookupUltimateHost,
  defaultFtpFactory,
} = require('../services.cjs');
const { profileDevice, radioProfileStorage } = require('../radio/world-radio-profile.cjs');

const ROM_FOLDER = '/Flash/roms';
const MAX_ROM = 32768;

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function romName(name) {
  if (
    typeof name !== 'string' ||
    !name ||
    name.length > 255 ||
    /[\\/\x00-\x1f\x7f]/.test(name) ||
    name === '.' ||
    name === '..'
  ) {
    throw fail('JIFFY_FILES', 'Invalid ROM filename.');
  }
  return name;
}

function jiffyStorage(folder) {
  function record(id) {
    if (typeof id !== 'string' || !id.trim()) throw fail('JIFFY_DEVICE', 'Missing Ultimate device identity.');
    const key = createHash('sha256').update(id).digest('hex');
    return radioProfileStorage(path.join(folder, key + '.json'));
  }
  return {
    readRecord: id => record(id).read(),
    async writeRecord(id, value) {
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      await record(id).write(value);
    },
  };
}

function jiffyDevice(services, options) {
  const { host, password = '', ftpUser = 'anonymous', ftpPassword = '', ftpPort = 21 } = options;
  if (
    typeof host !== 'string' ||
    !host ||
    host.length > 512 ||
    [password, ftpUser, ftpPassword].some(
      x => typeof x !== 'string' || x.length > 4096 || /[\r\n\0]/.test(x)
    ) ||
    !Number.isInteger(Number(ftpPort)) ||
    Number(ftpPort) < 1 ||
    Number(ftpPort) > 65535
  ) {
    throw fail('JIFFY_CONNECTION', 'Check the Ultimate connection settings.');
  }
  const device = profileDevice(services, host, password);
  let ftp;
  async function inRomFolder(callback) {
    try {
      if (!ftp || ftp.closed) {
        const target = await resolveLocalHost(
          ftpHostFromConfig(device.origin),
          lookupUltimateHost,
          AbortSignal.timeout(10000)
        );
        ftp = defaultFtpFactory(10000);
        await ftp.access({
          host: target.address,
          port: Number(ftpPort),
          user: ftpUser || 'anonymous',
          password: ftpPassword,
        });
        await ftp.cd(ROM_FOLDER);
      }
      return await callback(ftp);
    } catch (error) {
      ftp?.close();
      if (typeof error.code === 'string' && error.code.startsWith('JIFFY_')) throw error;
      throw fail('JIFFY_FTP', 'Check FTP access to the ROM folder on the Ultimate.');
    }
  }
  async function readFile(client, name) {
    const chunks = [];
    let length = 0;
    const output = new Writable({
      write(chunk, encoding, done) {
        length += chunk.length;
        if (length > MAX_ROM) return done(fail('JIFFY_ROM', 'Unsupported ROM size.'));
        chunks.push(chunk);
        done();
      },
    });
    await client.downloadTo(output, romName(name));
    return Buffer.concat(chunks, length);
  }
  return {
    ...device,
    listRoms: () =>
      inRomFolder(async client =>
        (await client.list()).map(item => ({ name: item.name, size: item.size, directory: item.isDirectory }))
      ),
    readRom: name => inRomFolder(client => readFile(client, name)),
    putRom(name, raw) {
      romName(name);
      if (!(raw instanceof Uint8Array) || !raw.length || raw.length > MAX_ROM)
        throw fail('JIFFY_ROM', 'Unsupported ROM size.');
      const bytes = Buffer.from(raw);
      return inRomFolder(async client => {
        const existing = async () =>
          (await client.list()).find(item => item.name.toLowerCase() === name.toLowerCase());
        const acceptExisting = async entry => {
          if (
            entry.isDirectory ||
            entry.size !== bytes.length ||
            !(await readFile(client, entry.name)).equals(bytes)
          ) {
            throw fail('JIFFY_CONFLICT', 'A different file already uses this ROM name.');
          }
        };
        const previous = await existing();
        if (previous) return acceptExisting(previous);
        const temporary = 'CMD-' + randomUUID() + '.tmp';
        let promoted = false;
        try {
          await client.uploadFrom(Readable.from([bytes]), temporary);
          if (!(await readFile(client, temporary)).equals(bytes))
            throw fail('JIFFY_VERIFY', 'The uploaded ROM did not match the original.');
          const appeared = await existing();
          if (appeared) return await acceptExisting(appeared);
          await client.rename(temporary, name);
          promoted = true;
        } finally {
          if (!promoted) await client.remove(temporary, true).catch(() => {});
        }
      });
    },
    async readMemory(address, length) {
      if (!/^[a-f0-9]{1,4}$/i.test(address) || !Number.isInteger(length) || length < 1 || length > 8192)
        throw fail('JIFFY_VERIFY', 'Invalid ROM verification range.');
      const reply = await services.handleRequest(
        {
          url: device.origin + '/v1/machine:readmem?address=' + address + '&length=' + length,
          method: 'GET',
          headers: password ? { 'x-password': password } : {},
        },
        AbortSignal.timeout(10000)
      );
      if (reply.status !== 200 || reply.body?.length !== length)
        throw fail('JIFFY_VERIFY', 'Could not verify the active KERNAL on the Ultimate.');
      return Buffer.from(reply.body);
    },
    close() {
      ftp?.close();
    },
  };
}

module.exports = { jiffyDevice, jiffyStorage };
