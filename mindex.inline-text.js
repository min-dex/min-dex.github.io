/* Deliberately limited inline Markdown: paired **bold**, within one line. */
(function () {
  "use strict";
  function runs(value) {
    const text=String(value??""),out=[];
    const pattern=/(?<!\*)\*\*([^*\r\n]+?)\*\*(?!\*)/g;
    let cursor=0;
    for(const match of text.matchAll(pattern)) {
      if(match.index>cursor)out.push({text:text.slice(cursor,match.index),bold:false});
      out.push({text:match[1],bold:true});cursor=match.index+match[0].length;
    }
    if(cursor<text.length)out.push({text:text.slice(cursor),bold:false});
    return out;
  }
  function toggle(input) {
    if(!input||input.disabled||input.readOnly)return;
    const before=typeof document!=='undefined'&&numberedInput(input)?snapshot(input):null;
    const {value,selectionStart:start,selectionEnd:end}=input;
    // A formatting command without a selection must not write raw Markdown
    // markers into the document. Keep the caret and editor focus unchanged.
    if(start===end){input.focus({preventScroll:true});return;}
    let from=start,to=end;
    // Include markers around the retained selection before toggling line by line.
    if(start>=2&&value.slice(start-2,start)==="**"&&value.slice(end,end+2)==="**") {from-=2;to+=2;}
    const selected=value.slice(from,to),lines=selected.split('\n');
    // A list marker is structure, not part of the bold range.
    const parts=lines.map(line=>{
      const prefix=before?line.match(isFooter(input)?footerPattern:numberPattern)?.[0]||'':'';
      return {prefix,body:line.slice(prefix.length)};
    });
    const isBold=line=>/^\*\*[^*\r\n]+\*\*$/.test(line);
    const nonempty=parts.map(part=>part.body).filter(line=>line.trim());
    const remove=nonempty.length>0&&nonempty.every(isBold);
    const replacement=selected==='****'?'':parts.map(({prefix,body:line})=>prefix+(!line.trim()?line:remove?line.slice(2,-2):isBold(line)?line:`**${runs(line).map(r=>r.text).join('')}**`)).join('\n');
    const offset=!remove&&lines.length===1&&replacement.startsWith('**')?2:0;
    input.focus({preventScroll:true});input.setRangeText(replacement,from,to,'select');
    input.setSelectionRange(from+offset,from+replacement.length-offset);
    if(before){applyNumbered(input,true);remember(input,before);}
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  const numberPattern=/^[ \t　]*(?:(\d+)[.)]|([①-⑳]))[ \t]*/u;
  const footerPattern=/^[ \t]*(?:[◈◇◆♢][ \t]*)+/u;
  function footerLine(line) {
    if(!line.trim()||line.startsWith(continuation))return line;
    return '◈ '+line.replace(footerPattern,'').trimStart();
  }
  const isFooter=input=>input.hasAttribute('data-announcement-footer');
  const numberLabel=n=>n<=20?String.fromCodePoint(0x2460+n-1):`${n}.`;
  const continuation="　 ";
  function listLine(line,preserveSpacing=false) {
    const styled=runs(line),plain=styled.map(r=>r.text).join(''),match=plain.match(numberPattern);
    if(!match)return null;
    let skip=match[0].length;
    if(preserveSpacing)skip-=Math.max(0,(match[0].match(/[ \t]+$/)?.[0].length||0)-1);
    const body=styled.map(run=>{
      const text=run.text.slice(skip);skip=Math.max(0,skip-run.text.length);
      return text&&run.bold?`**${text}**`:text;
    }).join('');
    return {number:match[1]?Number(match[1]):match[2].codePointAt(0)-0x2460+1,body};
  }
  function mapColumn(before,after,column,markersOnly) {
    let prefix=0,suffix=0;
    while(prefix<Math.min(before.length,after.length)&&before[prefix]===after[prefix])prefix++;
    while(suffix<Math.min(before.length,after.length)-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
    if(column<prefix)return column;
    if(column>=before.length-suffix)return after.length-(before.length-column);
    return markersOnly?Math.min(column,after.length-suffix):after.length-suffix;
  }
  function numbered(value,caret=String(value).length,markersOnly=false,footer=false) {
    value=String(value);let count=0;
    const originals=value.split('\n');
    const lines=originals.map(line=>{
      if(footer)return markersOnly&&!footerPattern.test(line)?line:footerLine(line);
      const marker=listLine(line);
      if(marker)return `${numberLabel(++count)} ${marker.body}`;
      if(markersOnly||!line.trim())return line;
      return (count===0?`${numberLabel(++count)} `:continuation)+line.trimStart();
    });
    const before=value.slice(0,caret).split('\n'),row=before.length-1;
    const mapped=mapColumn(originals[row]||'',lines[row]||'',before.at(-1).length,markersOnly);
    const result=lines.join('\n');
    return {value:result,caret:Math.min(result.length,lines.slice(0,row).reduce((n,line)=>n+line.length+1,0)+mapped)};
  }
  function applyNumbered(input,markersOnly=false) {
    const result=numbered(input.value,input.selectionStart,markersOnly,isFooter(input));
    if(result.value===input.value)return;
    const end=numbered(input.value,input.selectionEnd,markersOnly,isFooter(input)).caret,direction=input.selectionDirection;
    input.value=result.value;input.setSelectionRange(result.caret,end,direction);
  }
  // The caller measures the output. Preserve authored line breaks and emphasis
  // inside each fragment and carry the item number across page boundaries.
  const announcementSubitem = line => /^[^\S\r\n]*-[^\S\r\n]+\S/u.test(line);
  function announcementPages(items, fits) {
    const pages=[];
    let page=[];
    const flush=()=>{if(page.length)pages.push(page);page=[];};
    for(const item of items) {
      if(fits([...page,item])) {page.push(item);continue;}
      if(page.length){
        flush();
        if(fits([item])) {page.push(item);continue;}
      }
      const runsWithOffsets=[];
      let text="";
      for(const [i,line] of item.lines.entries()){
        if(i)text+="\n";
        for(const run of runs(line)){
          runsWithOffsets.push({...run,start:text.length,end:text.length+run.text.length});
          text+=run.text;
        }
      }
      const words=[...text.matchAll(/\S+/gu)];
      const fragment=(first,last)=>{
        const start=first===0?0:words[first].index;
        const end=last===words.length-1?text.length:words[last].index+words[last][0].length;
        let styled="",cursor=start;
        for(const run of runsWithOffsets){
          if(run.end<=start||run.start>=end)continue;
          const left=Math.max(run.start,start),right=Math.min(run.end,end);
          styled+=text.slice(cursor,left);
          const body=text.slice(left,right);
          styled+=run.bold?`**${body}**`:body;
          cursor=right;
        }
        const lineStart = start ? text.lastIndexOf("\n", start - 1) + 1 : 0;
        const continuedSubitem = start > lineStart && announcementSubitem(text.slice(lineStart));
        return {...item,continuedSubitem,lines:(styled+text.slice(cursor,end)).split("\n")};
      };
      for(let first=0;first<words.length;){
        let low=first,high=words.length-1,last=first-1;
        while(low<=high){
          const middle=Math.floor((low+high)/2);
          if(fits([...page,fragment(first,middle)])){last=middle;low=middle+1;}
          else high=middle-1;
        }
        if(last<first&&page.length){flush();continue;}
        if(last<first){
          // A single unbroken token can span more than a whole slide.
          const word=words[first];
          const letters=Array.from(new Intl.Segmenter("ko",{granularity:"grapheme"}).segment(word[0]),
            ({segment,index})=>({0:segment,index:word.index+index}));
          if(letters.length>1){
            words.splice(first,1,...letters);
            continue;
          }
        }
        last=Math.max(first,last);
        page.push(fragment(first,last));
        first=last+1;
        if(first<words.length)flush();
      }
    }
    flush();
    return pages;
  }

  window.MindexInlineText=Object.freeze({runs,plain:value=>runs(value).map(r=>r.text).join(''),toggle,numbered,listLine,footerLine,announcementPages,announcementSubitem});
  if(typeof document==='undefined')return;
  const numberedInput=input=>input.matches?.('[data-announcement-numbered],[data-announcement-footer]')&&!input.disabled&&!input.readOnly;
  const histories=new WeakMap(),pending=new WeakMap(),composing=new WeakSet();
  const snapshot=input=>({value:input.value,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection});
  function remember(input,before) {
    if(!before||before.value===input.value)return;
    const h=histories.get(input)||{undo:[],redo:[]};
    h.undo.push(before);if(h.undo.length>100)h.undo.shift();h.redo=[];histories.set(input,h);
  }
  function restore(input,redo=false) {
    const h=histories.get(input),from=redo?h?.redo:h?.undo,to=redo?h?.undo:h?.redo;
    if(!from?.length)return;
    to.push(snapshot(input));const saved=from.pop();
    input.value=saved.value;input.setSelectionRange(saved.start,saved.end,saved.direction);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function deleteEmptyItem(input) {
    const caret=input.selectionStart;
    if(caret!==input.selectionEnd)return false;
    const start=input.value.slice(0,caret).lastIndexOf('\n')+1;
    const next=input.value.indexOf('\n',caret);
    const end=next<0?input.value.length:next;
    const marker=listLine(input.value.slice(start,end));
    if(!marker||marker.body.trim())return false;
    const before=snapshot(input);
    // Consume only one line break so both neighbouring items stay intact.
    if(next>=0)input.setRangeText('',start,end+1,'start');
    else input.setRangeText('',Math.max(0,start-1),end,'start');
    applyNumbered(input,true);remember(input,before);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    return true;
  }
  function enter(input,shift=false) {
    const before=snapshot(input),start=input.selectionStart,end=input.selectionEnd;
    const lineStart=start===0?0:input.value.lastIndexOf('\n',start-1)+1;
    const lineEnd=input.value.indexOf('\n',start),tailEnd=lineEnd<0?input.value.length:lineEnd;
    const line=input.value.slice(lineStart,tailEnd);
    const next=isFooter(input)?"◈ ":"1. ";
    const prefix=line.match(isFooter(input)?footerPattern:numberPattern)?.[0]||'';
    const marker=isFooter(input)?prefix&&{body:line.slice(prefix.length)}:listLine(line);
    if(!shift&&marker&&!marker.body.trim()){
      input.setRangeText('',lineStart,Math.max(lineStart+prefix.length,end),'end');
    }else if(!shift&&marker&&start===end&&start<=lineStart+prefix.length){
      input.setRangeText(next+'\n',lineStart,lineStart,'start');input.setSelectionRange(lineStart+next.length,lineStart+next.length);
    }else{
      input.setRangeText('\n'+(shift?continuation:next),start,end,'end');
    }
    applyNumbered(input);remember(input,before);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  document.addEventListener('keydown',event=>{
    const input=event.target;
    if(!numberedInput(input)||event.isComposing||composing.has(input)||event.altKey)return;
    if((event.metaKey||event.ctrlKey)&&['z','y'].includes(event.key.toLowerCase())){
      event.preventDefault();event.stopPropagation();restore(input,event.shiftKey||event.key.toLowerCase()==='y');return;
    }
    if(!event.metaKey&&!event.ctrlKey&&['Backspace','Delete'].includes(event.key)&&deleteEmptyItem(input)){
      event.preventDefault();event.stopPropagation();return;
    }
    if(event.key!=='Enter'||event.metaKey||event.ctrlKey)return;
    event.preventDefault();event.stopPropagation();enter(input,event.shiftKey);
  },true);
  document.addEventListener('beforeinput',event=>{
    const input=event.target;
    if(!numberedInput(input))return;
    if(!event.isComposing&&!composing.has(input)&&event.cancelable){
      if(['deleteContentBackward','deleteContentForward'].includes(event.inputType)&&deleteEmptyItem(input)){event.preventDefault();return;}
      if(['historyUndo','historyRedo'].includes(event.inputType)){event.preventDefault();restore(input,event.inputType==='historyRedo');return;}
      if(['insertParagraph','insertLineBreak'].includes(event.inputType)){event.preventDefault();enter(input);return;}
    }
    if(!composing.has(input))pending.set(input,snapshot(input));
  },true);
  document.addEventListener('compositionstart',event=>{
    const input=event.target;
    if(!numberedInput(input))return;
    pending.set(input,snapshot(input));composing.add(input);
  },true);
  function finishInput(input,type) {
    const before=pending.get(input);pending.delete(input);
    if(type==='insertFromPaste')applyNumbered(input);
    else if(type?.startsWith('delete'))applyNumbered(input,true);
    else if(type?.startsWith('insert')&&before&&(isFooter(input)||!before.value.trim())&&input.value.trim())applyNumbered(input);
    remember(input,before);
  }
  document.addEventListener('compositionend',event=>{
    const input=event.target;
    if(!numberedInput(input))return;
    queueMicrotask(()=>{
      composing.delete(input);
      if(!input.isConnected)return;
      finishInput(input,'insertCompositionText');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
  },true);
  document.addEventListener('input',event=>{
    const input=event.target;
    if(!numberedInput(input)||event.isComposing||composing.has(input)||!event.inputType)return;
    finishInput(input,event.inputType);
  },true);
  document.addEventListener('keydown',event=>{
    if(event.isComposing||event.altKey||!(event.metaKey||event.ctrlKey)||event.key.toLowerCase()!=='b'||!event.target.matches('[data-inline-bold]'))return;
    event.preventDefault();event.stopPropagation();toggle(event.target);
  },true);
  document.addEventListener('pointerdown',event=>{
    if(event.button===0&&event.target.closest('[data-inline-bold-button]'))event.preventDefault();
  },true);
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-inline-bold-button]');if(!button)return;
    event.preventDefault();event.stopPropagation();toggle(button.closest('[data-inline-bold-editor]')?.querySelector('[data-inline-bold]'));
  },true);
})();
