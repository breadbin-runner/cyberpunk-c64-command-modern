  const exportLock = useRef(false);
  const [exportingDisk, setExportingDisk] = useState(false);
  const [exportNotice, setExportNotice] = useState(null);

  function suggestedDiskName() {
    const suggested = (diskInfo?.diskName || 'disk').trim().replace(/[^a-zA-Z0-9_-]/g,'_').toLowerCase();
    return suggested && !workbenchFieldError('download',suggested,format) ? suggested : 'disk';
  }

  function diskFilename(name) {
    return name + '.' + format;
  }

  async function saveWorkbenchImage(filename,snapshot = bytes) {
    if (!snapshot || exportLock.current) return false;
    const imageRequest = loadImageRequest.current;
    const nativeSave = window.c64Desktop?.saveDiskImage;
    exportLock.current = true;
    setExportingDisk(true);
    setExportNotice(null);
    const activity = (nativeSave || window.showSaveFilePicker) && beginSystemAnimation('disk', {
      detail: CommandI18n.message('pair.55c2a793ba61'),
    });
    try {
      if (nativeSave) {
        const outcome = await nativeSave(filename,snapshot);
        if (outcome === 'cancelled') {
          activity.finish('cancelled','DOWNLOAD CANCELLED');
          setExportNotice({bytes:snapshot,text:CommandI18n.message('pair.3e392aa01b20')});
          return false;
        }
        if (outcome !== 'saved') throw new Error('File not saved');
      } else if (window.showSaveFilePicker) {
        const handle = await window.showSaveFilePicker({suggestedName:filename});
        const writer = await handle.createWritable();
        try {
          await writer.write(snapshot);
          await writer.close();
        } catch (error) {
          await writer.abort().catch(()=>{});
          throw error;
        }
      } else {
        const link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([snapshot],{type:'application/octet-stream'}));
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
        setExportNotice({bytes:snapshot,text:CommandI18n.message('pair.ac2fd5c73b44')});
        return false;
      }
      const current = currentDiskBytes.current;
      if (current === snapshot) savedDiskBytes.current = snapshot;
      const message = current === snapshot ? CommandI18n.message('pair.ba39e05b77d5')
        : CommandI18n.message('pair.59523cc47ea5');
      if (imageRequest === loadImageRequest.current) setExportNotice({bytes:current,text:message});
      activity.finish(true,current === snapshot ? 'DISK IMAGE DOWNLOADED' : message);
      return current === snapshot;
    } catch (error) {
      const cancelled = error.name === 'AbortError';
      const text = cancelled ? CommandI18n.message('pair.3e392aa01b20')
        : CommandI18n.message('pair.27fa03d27e92');
      activity?.finish(cancelled ? 'cancelled' : false,cancelled ? 'DOWNLOAD CANCELLED' : text);
      setExportNotice({bytes:snapshot,text});
      return false;
    } finally {
      exportLock.current = false;
      setExportingDisk(false);
    }
  }

  const downloadImage = () => {
    if (!bytes || !format || exportLock.current) return;
    setDialog({type:'download',title:'DOWNLOAD IMAGE',message:'File name without extension:',
      defaultValue:suggestedDiskName(),placeholder1:'FILE NAME',currentFormat:format,
      onConfirm:name=>saveWorkbenchImage(diskFilename(name))});
  };

  function confirmReplaceDisk(action,opener) {
    if (exportLock.current || workbenchWriteLock.current) return;
    if (!currentDiskBytes.current || currentDiskBytes.current === savedDiskBytes.current) {
      action();
      return;
    }
    const current = currentDiskBytes.current;
    setDialog({type:'disk-replace',opener,title:CommandI18n.message('pair.7ed3d4605c0c'),
      message:CommandI18n.message('pair.3919b118c30a'),
      onConfirm:()=>{if (currentDiskBytes.current === current) action();},
      onSave:async()=>{
        setDialog(null);
        if (currentDiskBytes.current !== current) return;
        const name = current === bytes ? diskFilename(suggestedDiskName()) : 'disk.' + detectFormat(current.length);
        if (await saveWorkbenchImage(name,current)) action();
      }});
  }

  React.useLayoutEffect(()=>{
    if (!bytes) return;
    function protectDisk(event) {
      const busy = exportLock.current || workbenchWriteLock.current;
      if (bytes === savedDiskBytes.current && !busy) return;
      if (!event.defaultPrevented && !busy && window.c64Desktop?.confirmDiskUnload) {
        const filename = workbenchFilename.toLowerCase().endsWith('.'+format) && !/[\\/]/.test(workbenchFilename)
          ? workbenchFilename : diskFilename(suggestedDiskName());
        let answer;
        try { answer = window.c64Desktop.confirmDiskUnload(filename,bytes); }
        catch { answer = 'failed'; }
        if (answer === 'discarded') return;
        if (answer === 'saved') {
          savedDiskBytes.current = bytes;
          setExportNotice({bytes,text:CommandI18n.message('pair.ba39e05b77d5')});
          return;
        }
        if (answer === 'failed') {
          const message = CommandI18n.message('pair.27fa03d27e92');
          setExportNotice({bytes,text:message});
          beginSystemAnimation('disk').finish(false,message);
        }
      }
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload',protectDisk);
    return ()=>window.removeEventListener('beforeunload',protectDisk);
  },[bytes,format,workbenchFilename,diskInfo,beginSystemAnimation]);
