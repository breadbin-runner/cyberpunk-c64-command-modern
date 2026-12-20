/* This is a color preview on the owner's photograph, not a camera feed. The
   red function keycaps keep their material color when the LED settings change. */
function LightStudioPhoto({caseValues,keyboardValues}){
  const hues=[0,6,24,43,54,73,87,102,125,146,156,165,185,197,210,224,236,252];
  function zone(values,id){
    const mode=values.mode;
    const palette=LED_COLORS.indexOf(values.color);
    const brightness=.48+.98*Math.max(1,Math.min(31,Number(values.brightness)||1))/31;
    const saturation={Pure:1.3,Bright:1,Pastel:.65,Whisper:.35}[values.tint]||1;
    const unknown=!mode||mode==='Default'||mode==='SID Music'||mode==='Sparkle';
    const filter=mode==='Off'?'grayscale(.98) brightness(.38)':unknown?'saturate(.6) brightness(.8)':
      'hue-rotate('+((palette>=0?hues[palette]:215)-215)+'deg) saturate('+saturation+') brightness('+brightness+')';
    return <g clipPath={'url(#light-photo-'+id+')'}><g style={{filter}}><use href="#light-photo-source" className={mode?.includes('Rainbow')?'cx-light-rainbow':''}/></g></g>;
  }
  return <figure className="cx-light-preview">
    <svg viewBox="25 0 630 356" aria-hidden="true">
      <defs>
        <image id="light-photo-source" width="680" height="356" preserveAspectRatio="none" href="assets/originals/c64-keyboard.webp"/>
        <clipPath id="light-photo-case"><path d="M64 142 Q65 124 83 105 L174 10 Q178 7 186 9 L573 109 535 321 Q529 341 514 340 L85 195 Q58 183 64 142Z"/></clipPath>
        <clipPath id="light-photo-keys"><path d="M102 103 147 43 462 135 434 216 145 145Z"/></clipPath>
        <clipPath id="light-photo-functions"><path d="M468 233 492 145 524 154 498 240Z"/></clipPath>
      </defs>
      <use href="#light-photo-source" style={{filter:'saturate(.38) brightness(.73)'}}/>
      {zone(caseValues,'case')}{zone(keyboardValues,'keys')}
      <use href="#light-photo-source" clipPath="url(#light-photo-functions)"/>
    </svg>
    <figcaption>
      <strong>{CommandI18n.message('pair.870150a3468d')}</strong>
      {[[CommandI18n.message('pair.a4ec40798e63'),caseValues],[CommandI18n.message('pair.f8071646270b'),keyboardValues]].map(([title,values])=>
        <span className="ls-preview-zone" key={title}><i aria-hidden="true" style={{background:lightSwatch(values)}}/>
          <span>{title}</span><b>{values.mode?CommandI18n.text(values.mode):'—'}</b></span>)}
    </figcaption>
  </figure>;
}
