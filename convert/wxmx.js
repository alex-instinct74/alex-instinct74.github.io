// wxMaxima worksheets (.wxmx) to a Maxima batch script (.mac) or plain text. Computed output and images are not carried over.
(function(){
  const bad=m=>{throw new Error(m);};
  window.ConvertWxmx=async function(file,target){
    if(file.size>100*1024*1024)bad('This file is too large to convert here.');
    let zip;try{zip=await window.JSZip.loadAsync(await file.arrayBuffer());}catch(e){bad('This is not a wxMaxima worksheet, or it is damaged.');}
    const entry=zip.file('content.xml');if(!entry)bad('This is not a wxMaxima worksheet (no content inside).');
    // control characters that XML 1.0 forbids can appear in saved worksheets
    const xml=(await entry.async('string')).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&#(x0*(?:[0-8bcef]|1[0-9a-f])|0*(?:[0-8]|1[124-9]|2\d|3[01]));/gi,'');
    const doc=new DOMParser().parseFromString(xml,'text/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.nodeName!=='wxMaximaDocument')bad('The worksheet inside this file is damaged.');
    const child=(node,name)=>Array.from(node.children).find(c=>c.nodeName===name);
    const out=[];let code=0;
    for(const cell of doc.getElementsByTagName('cell')){
      const type=cell.getAttribute('type');
      const input=child(cell,'input'),editor=child(cell,'editor')||(input&&child(input,'editor'));
      if(type==='image'){const cap=(editor?Array.from(editor.getElementsByTagName('line'),l=>l.textContent).join(' ').trim():'').replace(/\*\//g,'* /'),note='[image not included'+(cap?': '+cap:'')+']';out.push(target==='mac'?'/* '+note+' */':note);continue;}
      if(!editor)continue;
      // a carriage return marks a soft wrap that wxMaxima inserted in place of a space
      const text=Array.from(editor.getElementsByTagName('line'),l=>l.textContent.replace(/\r/g,editor.getAttribute('type')==='input'?'\n':' ')).join('\n').replace(/\s+$/,'');
      if(!text)continue;
      if(type==='code'){
        code++;
        if(target==='mac'){const bare=text.replace(/\/\*[\s\S]*?\*\//g,'').trim();out.push(bare&&!/[;$]$/.test(bare)&&!bare.startsWith(':')?text+(/\*\/$/.test(text)?'\n;':';'):text);}
        else out.push(text);
      }else if(target==='mac')out.push('/* '+text.replace(/\/\*/g,'/ *').replace(/\*\//g,'* /')+' */');
      else out.push(text);
    }
    if(!out.length||target==='mac'&&!code)bad(target==='mac'?'This worksheet holds no code. Choose TXT instead.':'This worksheet is empty.');
    return new Blob([out.join('\n\n')+'\n'],{type:'text/plain'});
  };
})();
