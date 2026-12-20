// VIC pixels are palette indices. Derive a polarity-independent 64-bit shape
// for every two-colour cell. Keep a second word to reject hash collisions.
const FlipVision=(()=>{
  const W=384;
  function unpack(frame,h){
    if(![240,272].includes(h)||frame?.length!==h*192)throw Error('frame');
    const out=new Uint8Array(W*h);
    for(let i=0;i<frame.length;i++){out[i*2]=frame[i]&15;out[i*2+1]=frame[i]>>>4;}
    return out;
  }
  function alphabet(banks){
    const table=new Map();
    for(const bank of banks)for(const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.$#-:*!?,"<>/='){
      const code=c>'@'&&c<='Z'?c.charCodeAt(0)-64:c.charCodeAt(0);
      const offset=(code>>4)*1024+(code%16)*8;
      let a=0,b=0;
      for(let j=0;j<64;j++){
        const bit=+(bank[offset+(j>>3)*128+(j&7)]!==bank[offset]);
        if(j<32)a=a*2+bit;else b=b*2+bit;
      }
      if(!a&&!b)continue;
      if(!table.has(a))table.set(a,new Map());
      table.get(a).set(b,c);
    }
    return table;
  }
  // Also find text offset from the stock 40-column grid. Reject noisy cells
  // early, without running JS regular expressions across the pixel buffer.
  function read(pixels,h,table){
    const rows=[];
    for(let y=0;y<=h-8;y++){
      const phases=[];
      cell:for(let x=0;x<=W-8;x++){
        const origin=y*W+x,base=pixels[origin];
        let other=-1,a=0,b=0;
        if(pixels[origin+1]===base&&pixels[origin+2]===base&&pixels[origin+3]===base&&
          pixels[origin+4]===base&&pixels[origin+5]===base&&pixels[origin+6]===base&&pixels[origin+7]===base&&
          pixels[origin+W+2]===base&&pixels[origin+W+4]===base&&pixels[origin+W+5]===base&&
          pixels[origin+3*W+3]===base&&pixels[origin+5*W+3]===base&&
          pixels[origin+2*W+3]===base&&pixels[origin+2*W+1]===base&&pixels[origin+2*W+5]===base&&
          pixels[origin+4*W+1]===base&&pixels[origin+6*W+4]===base)continue;
        let lo;
        for(let r=0;r<8;r++){
          let row=0;
          for(let k=origin+r*W;k<origin+r*W+8;k++){
            const colour=pixels[k];
            if(colour!==base){
              if(other<0)other=colour;
              else if(other!==colour)continue cell;
            }
            row=row*2+(colour!==base);
          }
          if(r<4)a=a*256+row;else b=b*256+row;
          if(r===3){lo=table.get(a);if(!lo)continue cell;}
        }
        const letter=lo.get(b);if(!letter)continue;
        const phase=x%8,group=phases[phase]||(phases[phase]=[]);
        group.push({x,letter});
      }
      for(const group of phases){
        if(!group?.length)continue;
        let str='',last=group[0].x;
        for(const entry of group){
          for(let x=last+8;x<entry.x;x+=8){
            let space=true;
            const start=y*W+x;
            for(let j=0;j<64;j++)if(pixels[start+(j>>3)*W+(j&7)]!==pixels[start]){space=false;break;}
            str+=space?' ':'?';
          }
          str+=entry.letter;last=entry.x;
        }
        if(/[A-Z0-9]/.test(str))rows.push({y,x:group[0].x,end:last+8,str});
      }
    }
    // Discard isolated accidental glyphs on neighbouring scanlines.
    const real=rows.filter(r=>r.str.length>=2||/^[A-Z0-9]$/.test(r.str)&&rows.some(s=>s.str.length>=3&&Math.abs(s.y-r.y)>=8&&Math.abs(s.y-r.y)<=18));
    return real.filter(r=>!real.some(s=>s.str.length>r.str.length&&Math.abs(s.y-r.y)<8))
      .map(row=>row.str);
  }
  // A 64 x 24 one-bit descriptor samples only the selected rectangle. No
  // palettes or full frames survive. Require foreground and spatial detail.
  function feature(p,h,box){
    if(!Array.isArray(box)||box.length!==4||!box.every(Number.isInteger))return null;
    const [x,y,w,d]=box;
    if(x<0||y<0||w<24||d<8||x+w>W||y+d>h)return null;
    const count=new Uint32Array(16),a=new Uint8Array(1536);
    for(let i=0;i<a.length;i++){
      a[i]=p[(y+Math.floor(((i>>6)+0.5)*d/24))*W+x+Math.floor(((i&63)+0.5)*w/64)];
      count[a[i]]++;
    }
    const bg=count.indexOf(Math.max(...count));
    if(count[bg]>1460||count[bg]<720)return null;
    let code='',bits=0,edges=0;
    for(let i=0;i<a.length;i++){
      bits=(bits<<1)+(a[i]!==bg);
      if((i&63)&&((a[i]===bg)!==(a[i-1]===bg)))edges++;
      if(i%4===3){code+=bits.toString(16);bits=0;}
    }
    return edges>=60?code:null;
  }
  function similar(a,b){
    if(!a||!b||a.length!==384||b.length!==384)return false;
    const pop=[0,1,1,2,1,2,2,3,1,2,2,3,2,3,3,4];
    let diff=0;
    for(let i=0;i<384;i++)diff+=pop[parseInt(a[i],16)^parseInt(b[i],16)];
    return Math.min(diff,1536-diff)<=12;
  }
  // PAL Concert. Check two small silhouettes, then read the independently
  // animated 5 x 5 block letters in the lower border. No frame is retained.
  function shape(p,x,y,w,h){
    let hash=2166136261;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++)
      hash=Math.imul(hash^(p[(y+j)*W+x+i]===0?0:1),16777619);
    return hash>>>0;
  }
  function turnDisk(p){
    if(shape(p,36,65,112,112)!==1224980311||shape(p,226,60,126,126)!==959343711)return null;
    return turnLetters(p)?{cue:'concert-turn',motion:shapeOfLetters(p)}:null;
  }
  function turnLetters(p){
    const colours=[11,12,15,12,11],letters=new Set();
    // Five row masks per glyph. Avoid counting repeated fragments as letters.
    const masks=[
      [31,6,6,6,6], [27,27,27,27,31], [31,27,30,27,27], [30,27,27,27,27], // TURN
      [30,27,27,27,30], [24,24,24,24,24], [31,24,31,3,31], [27,27,30,27,27] // DISK
    ];
    for(let y=207;y<=242;y++)for(let x=184;x<=318;x++){
      const k=y*W+x;
      if(p[k]!==11||p[k-1]===11||p[k-W]===11||p[k+3*W]!==11)continue;
      const rows=[];
      for(let j=0;j<5;j++){
        let row=0;
        for(let i=0;i<5;i++)row=2*row+Number(p[k+j*4*W+4*i+1]===colours[j]);
        rows.push(row);
      }
      const hit=masks.findIndex(m=>m.every((r,i)=>rows[i]===r));
      // The right stem of U/R/N can look like a second, narrow I.
      if(hit===5&&p[k-12]===11&&p[k+4*W-12]===12)continue;
      if(hit>=0)letters.add(hit);
    }
    return letters.size>=3;
  }
  function shapeOfLetters(p){
    let hash=0;
    for(let y=208;y<261;y+=3)for(let x=184;x<336;x+=3)hash=(Math.imul(hash,31)+p[y*W+x])>>>0;
    return hash;
  }
  // The second caption has two fixed lines of 8-pixel blocks, crossed
  // by a moving white ribbon. Require both words, all five rows and motion.
  function nextDisk(p){
    if(p[76*W+152]!==4||p[156*W+164]!==4)return null;
    const colours=[4,8,2,8,4];
    function word(x,y,width,masks){
      for(let j=0;j<5;j++){
        let row=0;
        for(let i=0;i<width;i++){
          const k=(y+j*8+3)*W+x+i*8+1;
          row=2*row+Number(p[k]===colours[j]&&p[k+W+1]===colours[j]);
        }
        if(row!==masks[j])return false;
      }
      return true;
    }
    if(!word(152,76,23,[0x79f6df,0x6d86c6,0x6de386,0x6d86c6,0x6df6c6])||
       !word(164,156,20,[0xf37db,0xdb61b,0xdb7de,0xdb0db,0xf37db]))return null;
    let white=0;
    for(let y=0;y<272;y+=4)for(let x=0;x<200;x+=2)if(p[y*W+x]===1)white++;
    return white>=90?{cue:'concert-next',motion:shape(p,0,0,200,72)}:null;
  }
  function inspect(bytes,h,table,patterns=[]){
    const pixels=unpack(bytes,h);
    const lines=read(pixels,h,table);
    const prompt=FlipText.parse(lines)||(h===272?nextDisk(pixels)||turnDisk(pixels):null);
    const matches=patterns.filter(e=>h===e.h&&similar(feature(pixels,h,e.box),e.bits)).map(e=>e.id);
    return {prompt,matches};
  }
  return {unpack,alphabet,read,feature,similar,turnLetters,inspect};
})();
