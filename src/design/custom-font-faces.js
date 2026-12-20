function customFontFaces(url){
  return `@font-face{font-family:'C64 Pro Mono';src:url("${url}");font-weight:normal;font-style:normal}
    @font-face{font-family:'Command Latin';src:url("${url}");font-weight:100 900;unicode-range:U+0080-017F,U+20AC,U+2026,U+2013-2014,U+201C-201E}
    @font-face{font-family:'Command German';src:url("${url}");font-weight:100 900;unicode-range:U+00C4,U+00D6,U+00DC,U+00DF,U+00E4,U+00F6,U+00FC}`;
}
function safeCustomFontURL(url){return typeof url==='string'&&/^data:font\/(?:ttf|otf|woff2?);base64,[A-Za-z0-9+/=]+$/.test(url);}
