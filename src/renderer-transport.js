/* Browser-compatible fetch adapter for the narrow isolated Electron bridge.
   All original REST and FTP call sites still use their original response readers. */
async function desktopFetch(url, options = {}) {
  const signal = options.signal;
  const aborted = () => new DOMException('The operation was aborted.', 'AbortError');
  if (signal?.aborted) throw aborted();
  const target = new URL(String(url));
  const ftpUpload = target.origin === 'http://127.0.0.1:6464' && target.pathname === '/upload';
  // These are IPC fields validated by services.cjs. HTTP Headers would strip
  // spaces and reject Unicode paths (including decomposed umlauts on macOS).
  const headers = ftpUpload && options.headers && Object.getPrototypeOf(options.headers) === Object.prototype
    ? Object.fromEntries(Object.entries(options.headers).map(([key,value]) => [key.toLowerCase(),value]))
    : Object.fromEntries(new Headers(options.headers || {}).entries());
  let body = options.body;
  const id = options.transferId || crypto.randomUUID();
  const sidLighting = {};
  if (target.pathname === '/v1/runners:sidplay' && ['POST','PUT'].includes(options.method)) {
    const host = appLocalStorage.getItem('c64u-host');
    if (host && diskSetHost(host) === target.origin) {
      const zones = Number(appLocalStorage.getItem('c64u-studio-light:' + host.trim().toLowerCase()));
      if (Number.isInteger(zones) && zones >= 1 && zones <= 3) {
        sidLighting.studioLightZones = zones;
        if (options.method === 'PUT') sidLighting.sidFtp = options.sidFtp;
      }
    }
  }
  if (body instanceof Blob && body.type && !headers['content-type']) headers['content-type'] = body.type;
  const nativeUpload = ftpUpload && body instanceof File;
  const stopProgress=typeof options.onProgress==='function'?window.c64Desktop.onTransferProgress?.(id,options.onProgress):null;
  try {
  // Native selected files stream directly from disk to FTP, without loading an
  // entire file into renderer/main IPC buffers or imposing an artificial file-size cap.
  let pending = nativeUpload ? window.c64Desktop.uploadFile(id, {
    url:String(url),method:options.method || 'POST',headers,body:null,
  }, body) : null;
  if (!pending && body != null) {
    if (body instanceof Blob) {
      if (body.type && !headers['content-type']) headers['content-type'] = body.type;
      body = new Uint8Array(await body.arrayBuffer());
    } else if (typeof body === 'string') {
      body = new TextEncoder().encode(body);
      if (!headers['content-type']) headers['content-type'] = 'text/plain;charset=UTF-8';
    } else if (body instanceof ArrayBuffer) body = new Uint8Array(body);
    else if (ArrayBuffer.isView(body)) body = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    else throw new TypeError('Unsupported request body');
  }
  if (!pending && signal?.aborted) throw aborted();
  let rejectAbort;
  const interrupted = new Promise((_, reject) => { rejectAbort = reject; });
  const cancel = () => { window.c64Desktop.cancel(id); rejectAbort(aborted()); };
  // Invoke first: IPC preserves order, so cancellation cannot overtake creation.
  pending = pending || window.c64Desktop.request(id, {
    url: String(url), method: options.method || 'GET', headers, body: body ?? null, ...sidLighting,
  });
  signal?.addEventListener('abort', cancel, {once: true});
  if (signal?.aborted) cancel();
  try {
    const result = await Promise.race([pending, interrupted]);
    if (!result.ok) {
      const error = new Error(result.error || 'Desktop request failed');
      error.name = result.name || 'Error';
      throw error;
    }
    return new Response([204,205,304].includes(result.status) ? null : result.body,
      {status: result.status, headers: result.headers});
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  } finally {stopProgress?.();}
}

async function desktopSaveRemoteFile(url, options, filename) {
  const id = options.transferId || crypto.randomUUID(),signal=options.signal;
  const aborted=()=>new DOMException('The operation was aborted.','AbortError');
  if(signal?.aborted)throw aborted();
  let lastBytes;
  const reportBytes=bytes=>{
    lastBytes=bytes;
    options.onProgress(bytes);
  };
  const progress=typeof options.onProgress==='function';
  const stopProgress=progress?window.c64Desktop.onTransferProgress?.(id,reportBytes):null;
  const cancel=()=>window.c64Desktop.cancel(id);
  try{
    const pending=window.c64Desktop.saveRemoteFile(id,{
      url:String(url),method:'GET',headers:Object.fromEntries(new Headers(options.headers||{}).entries()),body:null,
    },filename);
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted)cancel();
    // Wait for main-process cleanup before starting the next queued file.
    const result=await pending;
    if(signal?.aborted)throw aborted();
    if(!result.ok){const error=new Error(result.error||'Download failed');error.name=result.name||'Error';throw error;}
    // The save response can arrive before the last progress event on its separate IPC channel.
    if(progress&&!result.cancelled&&Number.isSafeInteger(result.bytesWritten)&&lastBytes!==result.bytesWritten)reportBytes(result.bytesWritten);
    return !result.cancelled;
  }finally{signal?.removeEventListener('abort',cancel);stopProgress?.();}
}
