// Moodle GIFT quiz files (.gift) to CSV or JSON, read on this device
(function(){
  function fail(m){throw new Error(m);}
  var SPECIAL="~=#{}:\\";
  // escaped characters are parked in the private use area so they never act as syntax
  function hide(s){return s.replace(/\\([~=#{}:\\n])/g,function(_,c){return c==="n"?"\n":String.fromCharCode(0xe000+SPECIAL.indexOf(c));});}
  function show(s){return s.replace(/[\ue000-\ue006]/g,function(c){return SPECIAL[c.charCodeAt(0)-0xe000];}).trim();}
  function split2(s,sep){var i=s.indexOf(sep);return i<0?[s,""]:[s.slice(0,i),s.slice(i+sep.length)];}
  function answers(body,where){
    var general=split2(body,"####"), q={general_feedback:show(general[1]),answers:[]};
    body=general[0].trim();
    if(!body){q.type="essay";return q;}
    var tf=/^(TRUE|FALSE|T|F)\s*(?:#([\s\S]*))?$/i.exec(body);
    if(tf){var fb=(tf[2]||"").split("#");q.type="true_false";q.answers.push({text:tf[1][0].toUpperCase()==="T"?"True":"False",correct:true,weight:null,feedback:show(fb.slice(1).join("#")),wrong_answer_feedback:show(fb[0]||"")});return q;}
    var numeric=body[0]==="#";
    if(numeric)body=body.slice(1).trim();
    if(numeric&&!/^[=~]/.test(body))body="="+body;
    var parts=body.split(/([=~])/);
    if(parts[0].trim())fail(where+": answers must start with = or ~.");
    for(var i=1;i<parts.length;i+=2){
      var sign=parts[i], text=parts[i+1].trim(), w=/^%(-?\d+(?:\.\d+)?)%/.exec(text);
      if(w)text=text.slice(w[0].length);
      var f=split2(text,"#");
      if(!f[0].trim()&&sign==="="&&!f[1])fail(where+": there is an empty answer.");
      var a={text:show(f[0]),correct:w?+w[1]>0:sign==="=",weight:w?+w[1]:null,feedback:show(f[1])};
      if(numeric&&a.text){
        var n=/^([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?::(\d+(?:\.\d+)?)|\.\.([+-]?\d+(?:\.\d+)?))?$/.exec(a.text);
        if(!n)fail(where+": a numerical answer is not a readable number.");
      }
      q.answers.push(a);
    }
    if(!q.answers.length)fail(where+": no answers could be read.");
    var wrong=parts.indexOf("~")>=0;
    if(numeric)q.type="numerical";
    else if(!wrong&&q.answers.every(function(a){return a.text.indexOf("->")>=0;})){
      q.type="matching";
      q.answers=q.answers.map(function(a){var m=split2(a.text,"->");return {prompt:m[0].trim(),match:m[1].trim()};});
    }else q.type=wrong?"multiple_choice":"short_answer";
    return q;
  }
  function parse(text){
    var out=[], category="";
    var blocks=[], cur=[];
    text.replace(/^\ufeff/,"").split(/\r\n|\r|\n/).forEach(function(l){
      if(/^\s*\/\//.test(l))return;
      var c=/^\s*\$CATEGORY:(.*)$/.exec(l);
      if(c){if(cur.length)blocks.push({lines:cur,category:category});cur=[];category=c[1].trim();return;}
      if(!l.trim()){if(cur.length)blocks.push({lines:cur,category:category});cur=[];}else cur.push(l);
    });
    if(cur.length)blocks.push({lines:cur,category:category});
    blocks.forEach(function(b,i){
      var s=hide(b.lines.join("\n")).trim(), where="Question "+(i+1), title="", format="";
      var t=/^::([\s\S]*?)::/.exec(s);if(t){title=show(t[1]);s=s.slice(t[0].length).trim();}
      var f=/^\[(html|moodle|plain|markdown)\]/.exec(s);if(f){format=f[1];s=s.slice(f[0].length);}
      var open=s.indexOf("{"), close=s.indexOf("}"), q;
      if(open<0&&close<0){q={type:"description",answers:[],general_feedback:""};q.question=show(s);}
      else{
        if(open<0||close<open||s.indexOf("{",open+1)>=0||s.indexOf("}",close+1)>=0)fail(where+": braces do not pair up (blank lines are not allowed inside a question).");
        q=answers(s.slice(open+1,close),where);
        var after=s.slice(close+1);
        q.question=show(s.slice(0,open)+(after.trim()?"_____"+after:""));
      }
      out.push({number:i+1,category:b.category,title:title,type:q.type,format:format,question:q.question,answers:q.answers,general_feedback:q.general_feedback});
    });
    return out;
  }
  window.ConvertQuizGift=async function(file,target){
    if(file.size>5*1024*1024)fail("This quiz file is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer()), text;
    try{text=new TextDecoder(u[0]===0xff&&u[1]===0xfe?"utf-16le":"utf-8",{fatal:true}).decode(u);}catch(e){fail("Save this quiz file as UTF-8 and try again.");}
    var list=parse(text);
    if(!list.some(function(q){return q.type!=="description";}))fail("No GIFT questions with answer braces were found. Other programs also use the .gift ending.");
    if(target==="json")return new Blob([JSON.stringify({format:"GIFT",questions:list},null,2)],{type:"application/json"});
    function label(a){
      if(a.match!==undefined)return a.prompt+" -> "+a.match;
      return a.text+(a.weight!==null?" ("+a.weight+"%)":"");
    }
    function q(v){v=String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}
    var rows=[["number","category","title","type","question","correct_answers","wrong_answers","feedback"]].concat(list.map(function(x){
      var good=x.answers.filter(function(a){return a.match!==undefined||a.correct;}), bad=x.answers.filter(function(a){return a.match===undefined&&!a.correct;});
      var fb=x.answers.filter(function(a){return a.feedback||a.wrong_answer_feedback;}).map(function(a){return a.text+": "+[a.wrong_answer_feedback,a.feedback].filter(Boolean).join(" / ");});
      if(x.general_feedback)fb.push(x.general_feedback);
      return [x.number,x.category,x.title,x.type,x.question,good.map(label).join(" | "),bad.map(label).join(" | "),fb.join(" | ")];
    }));
    return new Blob([rows.map(function(r){return r.map(q).join(",");}).join("\r\n")+"\r\n"],{type:"text/csv"});
  };
})();
