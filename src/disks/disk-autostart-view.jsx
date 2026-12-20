/* Workbench addition: "Mount and start". Uses the Ultimate connection the
   Disk Flip panel already has, so no new settings and no new transport. */

function useDiskAutostart({withMediaStart, workbenchFilename, host, password, enabled, onAnimation, onMessage}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const controller = useRef(null);

  useEffect(() => () => controller.current?.abort(), [host,password,enabled]);

  const start = useCallback(async ({bytes, format, diskInfo, flipId = null, entry = null, drive = 'a', origin = null, filename = workbenchFilename, method = null, runAfterLoad = true}) => {
    if (controller.current) return;
    if (!enabled) { setError('Enable the Ultimate connection in Settings first.'); return; }
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true); setError(''); setNotice('');
    const label = entry?.name || diskInfo?.diskName || 'disk';
    const activity = onAnimation?.('disk', {detail: `AUTOSTART · ${String(label).toUpperCase()}`});
    try {
      // Whichever way worked for this disk last time is the way to try first.
      const key = imageKey(diskInfo, bytes);
      // Expand's first program needs the disk loader, including under JiffyDOS.
      const expand = !entry && format === 'd64' && isExpandFirst(filename);
      const chosen = method || (expand ? 'load-first' : rememberedStartMethod(key) || 'dma');
      const run = ['load','load-first'].includes(chosen) ? startViaLoad : autostartFromDisk;
      const outcome = await withMediaStart(flipId, (signal,mount) => run({
        bytes, format, diskInfo, entry, drive, imageOrigin: origin, filename, host, password,
        mount, signal: AbortSignal.any([abort.signal,signal]), wildcard: chosen === 'load-first', runAfterLoad,
        onStatus: ({message}) => setNotice(CommandI18n.text(message)),
      }));
      rememberStartMethod(key, chosen);
      const summary = outcome.kind === 'load'
        ? chosen === 'load-first' ? 'The LOAD command was sent. Check the C64 screen.' : `${outcome.name} was started through LOAD, the way you would type it. This disk will start that way from now on.`
        : outcome.kind === 'sid'
        ? `${outcome.name} is playing as SID music (${outcome.size} bytes).`
        : outcome.mountedFrom === 'device'
          ? `${outcome.name} started from drive ${outcome.drive.toUpperCase()}, reading the original file on the Ultimate.`
          : `${outcome.name} started from drive ${outcome.drive.toUpperCase()} from an uploaded copy.`;
      const translated=CommandI18n.text(summary);
      setNotice([translated,...(outcome.warnings||[]).map(warning=>CommandI18n.text(warning))].join(' '));
      onMessage?.(translated);
      activity?.finish(true, outcome.kind === 'sid' ? 'SID PLAYING' : outcome.kind === 'load' ? 'STARTED VIA LOAD' : 'PROGRAM STARTED');
    } catch (failure) {
      const cancelled = failure.name === 'AbortError';
      setNotice('');
      setError(cancelled ? '' : `Autostart failed: ${CommandI18n.error(failure.message)}`);
      activity?.finish(false, cancelled ? 'AUTOSTART CANCELLED' : failure.message);
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }, [withMediaStart, workbenchFilename, host, password, enabled, onAnimation, onMessage]);

  const cancel = useCallback(() => controller.current?.abort(), []);

  const clear=()=>{if(!controller.current){setNotice('');setError('');}};
  return {busy, notice, error, start, cancel, clear};
}

function DiskAutostartNotice({model}) {
  if (!model.notice && !model.error) return null;
  return <div className={`dw-notice${model.error ? ' is-error' : ''}`} role={model.error ? 'alert' : 'status'}>
    {model.error || model.notice}
    {model.busy && <> <button className="dw-link-button" onClick={model.cancel}>Cancel</button></>}
  </div>;
}
