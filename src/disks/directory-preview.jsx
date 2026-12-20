// A 40-column C64 line contains 320 native pixels. Paging the bitmap keeps
// long D81 listings below the browser's maximum canvas height.
const DIRECTORY_PAGE_ROWS = 25;
// RGB sampled from all 16 color-RAM values in VICE's unfiltered PAL output.
const DIRECTORY_PALETTE = [
  '#000000', '#ffffff', '#af3c58', '#7ef3d6', '#aa40f5', '#62d532', '#2c3dec', '#ffff46',
  '#b7631e', '#775300', '#ee7b95', '#626262', '#949494', '#b7ff86', '#7385ff', '#cdcdcd'
];

function paintDirectoryPages(container, rows, atlas) {
  const inks = new Map();
  function inkFor(color) {
    if (!inks.has(color)) {
      const ink = document.createElement('canvas');
      ink.width = atlas.width;
      ink.height = atlas.height;
      const ctx = ink.getContext('2d');
      ctx.drawImage(atlas, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = DIRECTORY_PALETTE[color];
      ctx.fillRect(0, 0, ink.width, ink.height);
      inks.set(color, ink);
    }
    return inks.get(color);
  }
  container.querySelectorAll('canvas').forEach((canvas, page) => {
    const ctx = canvas.getContext('2d', {alpha: false});
    ctx.fillStyle = DIRECTORY_PALETTE[6];
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const first = page * DIRECTORY_PAGE_ROWS;
    const end = Math.min(first + DIRECTORY_PAGE_ROWS, rows.length);
    for (let y = first; y < end; y++) {
      const line = rows[y];
      for (let x = 0; x < line.length; x++) {
        const code = line[x];
        if (code === 32) continue;
        const ink = inkFor(rows.colors[y][x]);
        ctx.drawImage(ink, (code % 16) * 8, (code >> 4) * 8, 8, 8, x * 8, (y - first) * 8, 8, 8);
      }
    }
  });
}

function DirectoryScreenPreview({bytes, format, diskInfo}) {
  const ref = useRef(null);
  const [fontError, setFontError] = useState(false);
  const rows = React.useMemo(() => directoryScreenRows(bytes, format, diskInfo), [bytes, format, diskInfo]);
  React.useLayoutEffect(() => {
    if (ref.current.closest('#wb-panel-analysis') && window.matchMedia('(max-height:650px)').matches && ref.current.getBoundingClientRect().bottom > window.innerHeight) {
      document.getElementById('wb-tab-analysis')?.scrollIntoView({block: 'start', behavior: 'instant'});
    }
  }, []);
  useEffect(() => {
    let current = true;
    const container = ref.current;
    setFontError(false);
    C64DirectoryGlyphs.atlas(rows.lowerCase).then(atlas => {
      if (current) paintDirectoryPages(container, rows, atlas);
    }).catch(() => { if (current) setFontError(true); });
    return () => { current = false; };
  }, [rows]);
  const pages = [];
  for (let start = 0; start < rows.length; start += DIRECTORY_PAGE_ROWS) {
    const height = Math.min(DIRECTORY_PAGE_ROWS, rows.length - start) * 8;
    pages.push(<canvas key={start} width={320} height={height} aria-hidden="true"/>);
  }
  const text = [diskInfo.diskName, ...diskInfo.files.map(entry =>
    String(entry.sizeBlocks) + '  "' + entry.name + '"  ' + entry.type
  )].join('\n');
  return <div className="c64-directory-preview">
    {fontError && <p role="status">{CommandI18n.message('pair.b2adac5ee9f5')}</p>}
    <div ref={ref} className="c64-directory-screen" hidden={fontError}>{pages}</div>
    <pre className={fontError ? 'c64-directory-text' : 'sr-only'} aria-label={CommandI18n.message('pair.f5a0925d67ff')} data-literal="">{text}</pre>
  </div>;
}
