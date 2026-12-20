/* Rotating lever drawn for the Evan-Amos 1541 photograph. The local lever
   silhouette is transformed into the photographed front-plane perspective. */
function set1541Lever(svg, degrees) {
  svg.querySelector('.moving-latch').setAttribute('transform',
    `translate(64 305) matrix(1 .5 -.04 .8 0 0) rotate(${degrees})`);
  const open=degrees<.1;
  svg.querySelector('.open-latch-photo').style.display=open?'':'none';
  for(const part of svg.querySelectorAll('.lever-cover,.lever-spindle,.moving-latch'))part.style.display=open?'none':'';
}
function set1541Disk(svg, distance, opacity) {
  const x=43+(1-distance)*138, y=292.8-(1-distance)*81;
  const disk=svg.querySelector('.physical-disk');
  disk.setAttribute('transform','matrix(1.49 .755 -1.38 .81 '+x+' '+y+')');
  disk.setAttribute('opacity',opacity);
}
function Drive1541Artwork({media,status,stationary=false,portrait=false,onPhase}) {
  const frame=useRef(null);
  const instance=React.useId().replace(/:/g,'');
  useEffect(()=>{
    const svg=frame.current;
    if(!svg)return;
    const smooth=t=>{const x=Math.max(0,Math.min(1,t));return x*x*(3-2*x);};
    const start=performance.now();
    let request,displayed='';
    function phase(value){
      if(value!==displayed){displayed=value;onPhase?.(value);}
    }
    if(stationary){set1541Disk(svg,0,0);set1541Lever(svg,status==='success'?90:0);return;}
    function paint(now){
      const ms=now-start;
      if(status==='error'){set1541Disk(svg,0,0);set1541Lever(svg,0);return;}
      if(status==='success'){
        set1541Disk(svg,0,0);set1541Lever(svg,90*smooth(ms/250));
        if(ms<250)request=requestAnimationFrame(paint);
        return;
      }
      const removal=media.previous?650:0;
      phase(media.previous&&ms<220?'release':media.previous&&ms<220+removal?'remove':
        ms<220+removal+570?'insert':'wait');
      set1541Lever(svg,media.previous ? 90*(1-smooth(ms/220)) : 0);
      let distance=0,opacity=0,name='';
      if(media.previous&&ms>=220&&ms<220+removal){
        const elapsed=ms-220;
        distance=1.12*smooth(elapsed/420);
        opacity=1-smooth((elapsed-420)/230);
        name=media.previous;
      }else if(ms>=220+removal){
        const elapsed=ms-220-removal;
        distance=1.12*(1-smooth((elapsed-150)/420));
        opacity=smooth(elapsed/150);
        name=media.next;
      }
      svg.querySelector('.disk-title').textContent=name.slice(0,18);
      set1541Disk(svg,distance,opacity);
      if(ms<220+removal+570)request=requestAnimationFrame(paint);
    }
    paint(start);
    return ()=>cancelAnimationFrame(request);
  },[media,status,stationary,onPhase]);
  return (
<svg ref={frame} className="cx-drive-art" viewBox={portrait?'0 0 600 437.234':'-118 -12 727 482'} aria-hidden="true">
          <defs>
            <image id={instance+'-c64-drive-photo'} href="assets/originals/1541.webp" x="0" y="0" width="600" height="437.234" />
            <clipPath id={instance+'-c64-case-outline'}><path d="M14 270 L17 226 Q18 209 29 203 L361 17 Q367 12 372 15 L576 100 Q583 103 583 112 L585 169 582 201 Q581 209 575 214 L241 417 Q234 423 226 418 L24 313 Q17 311 17 304Z"/></clipPath>
            <clipPath id={instance+'-c64-case-slot'}><path d="M35 288.5 201 373 -5 500 -174 414Z"/></clipPath>
            <clipPath id={instance+'-c64-latch-original'}><path d="M57.6 300.5 69.3 291.8 Q73.6 291.4 78.6 296.5 L83.6 299.1 108.9 310.8 108.9 315.6 96.8 323.4 70.8 310.6 66 311 Q60 311.2 57.6 306Z"/></clipPath>
            <linearGradient id={instance+'-c64-slot-shadow'} x2="0.2" y2="1"><stop stopColor="#2a1d15"/><stop offset="1" stopColor="#372a22"/></linearGradient>
            <linearGradient id={instance+'-c64-handle-face'} x2="0.27" y2="1"><stop stopColor="#6d5648"/><stop offset="1" stopColor="#503b2f"/></linearGradient>
            <mask id={instance+'-c64-disk-shape'} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect x="1.5" y="1.8" width="97" height="96" rx="0.8" fill="white"/><circle cx="50.8" cy="50" r="11.3"/><path d="M0 69.4H4.5V75H0Z"/></mask>
          </defs>
          <use href={'#'+instance+'-c64-drive-photo'} clipPath={'url(#'+instance+'-c64-case-outline)'}/>
          <ellipse cx="28.2" cy="299" rx="2.1" ry="2.8" transform="rotate(-19 28.2 299)" fill="#4f9858"/>
          <g className="lever-cover"><path d="M59 301 L76 292 L111 310 L111 317 L98 325 L64 309 Z" fill={'url(#'+instance+'-c64-slot-shadow)'}/></g>
          <g clipPath={'url(#'+instance+'-c64-case-slot)'}>
            <g className="physical-disk" opacity="0">
              <g mask={'url(#'+instance+'-c64-disk-shape)'}>
                <image href="assets/originals/disk.webp" width="100" height="100" preserveAspectRatio="none"/>
                <rect x="14" y="76" width="72" height="16" rx="1" fill="#e6d9b9"/>
                <path d="M17 79H83" stroke="#8b5a46" strokeWidth="1"/>
                <text className="disk-title" x="50" y="88" textAnchor="middle" fontFamily="monospace" fontSize="6" fill="#302b27"></text>
              </g>
            </g>
          </g>
          <use className="open-latch-photo" href={'#'+instance+'-c64-drive-photo'} clipPath={'url(#'+instance+'-c64-latch-original)'}/>
          <g className="moving-latch">
            <path d="M0 -3 H35 L36 3 H0 Z" fill="#422f24"/>
            <path d="M35 -3 L42 -8 L43 -2 L36 3 Z" fill="#4c392d"/>
            <path d="M0 -3 L7 -8 H42 L35 -3 Z" fill={'url(#'+instance+'-c64-handle-face)'} stroke="#766052" strokeWidth=".45"/>
          </g>
          <g className="lever-spindle"><path d="M59 301 L70 294 Q74 292 77 296 Q80 299 76 302 L66 309 Z" fill="#554237"/><ellipse cx="63" cy="305" rx="4.2" ry="5.4" transform="rotate(-28 63 305)" fill="#463428" stroke="#786252" strokeWidth=".7"/></g>
        </svg>
  );
}
