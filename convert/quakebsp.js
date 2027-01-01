// Quake 1 map geometry (.bsp version 29 and BSP2) to OBJ or STL, read on this device
(function(){
  function fail(m){throw new Error(m);}
  window.ConvertQuakeBsp=async function(file,target){
    if(file.size>64*1024*1024)fail("This map is too large to read here.");
    var buf=await file.arrayBuffer(), u=new Uint8Array(buf), v=new DataView(buf);
    if(u.length<124)fail("This is not a Quake .bsp map.");
    var magic=String.fromCharCode(u[0],u[1],u[2],u[3]), wide=magic==="BSP2";
    if(magic==="IBSP"||magic==="VBSP")fail("This is a Quake 2, Quake 3 or Source engine map. This page reads Quake 1 maps (version 29 and BSP2) only.");
    if(!wide&&v.getInt32(0,true)!==29)fail("This page reads Quake 1 maps (version 29 and BSP2) only.");
    function lump(i,size){
      var o=v.getInt32(4+i*8,true), l=v.getInt32(8+i*8,true);
      if(o<0||l<0||o+l>u.length||(size&&l%size))fail("This map is cut off or damaged.");
      return {o:o,l:l,n:size?l/size:0};
    }
    var tex=lump(2), verts=lump(3,12), info=lump(6,40), faces=lump(7,wide?28:20), edges=lump(12,wide?8:4), se=lump(13,4), models=lump(14,64), planes=lump(1,20);
    var names=[];
    if(tex.l>=4){
      var nt=v.getInt32(tex.o,true);
      for(var t=0;t<nt&&4+t*4+4<=tex.l;t++){
        var at=v.getInt32(tex.o+4+t*4,true), s="";
        if(at>=0&&at+16<=tex.l)for(var c=0;c<16&&u[tex.o+at+c];c++)s+=String.fromCharCode(u[tex.o+at+c]);
        names.push(s.replace(/\s/g,"_"));
      }
    }
    var points=[];
    for(var i=0;i<verts.n;i++){
      var pt=[v.getFloat32(verts.o+i*12,true),v.getFloat32(verts.o+i*12+4,true),v.getFloat32(verts.o+i*12+8,true)];
      if(!pt.every(Number.isFinite))fail("This map has damaged vertex positions.");
      points.push(pt);
    }
    function face(i){
      var o=faces.o+i*faces.l/faces.n, first=v.getInt32(o+(wide?8:4),true), n=wide?v.getInt32(o+12,true):v.getUint16(o+8,true), ti=wide?v.getInt32(o+16,true):v.getUint16(o+10,true);
      if(n<3||first<0||first+n>se.n)fail("A face in this map is damaged.");
      var loop=[];
      for(var k=0;k<n;k++){
        var e=v.getInt32(se.o+(first+k)*4,true), a=Math.abs(e);
        if(a>=edges.n)fail("A face in this map is damaged.");
        var p=wide?v.getUint32(edges.o+a*8+(e<0?4:0),true):v.getUint16(edges.o+a*4+(e<0?2:0),true);
        if(p>=points.length)fail("A face in this map is damaged.");
        loop.push(p);
      }
      // Quake winds faces clockwise; OBJ and STL expect counter-clockwise
      loop.reverse();
      var mi=ti<info.n?v.getInt32(info.o+ti*40+32,true):-1;
      return {loop:loop,texture:names[mi]||""};
    }
    var groups=[], total=0;
    for(var m=0;m<models.n;m++){
      var first=v.getInt32(models.o+m*64+56,true), count=v.getInt32(models.o+m*64+60,true);
      if(first<0||count<0||first+count>faces.n||(total+=count)>faces.n)fail("This map's model table is damaged, or it is a Hexen II map, which is not supported.");
      var list=[];for(var f=0;f<count;f++)list.push(face(first+f));
      groups.push(list);
    }
    if(!total)fail("This map has no surfaces to export.");
    if(target==="stl"){
      var tris=[];groups.forEach(function(g){g.forEach(function(f){for(var k=1;k<f.loop.length-1;k++)tris.push([points[f.loop[0]],points[f.loop[k]],points[f.loop[k+1]]]);});});
      var out=new DataView(new ArrayBuffer(84+tris.length*50));out.setUint32(80,tris.length,true);
      tris.forEach(function(t,i){
        var a=[0,1,2].map(function(d){return t[1][d]-t[0][d];}), b=[0,1,2].map(function(d){return t[2][d]-t[0][d];});
        var nr=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], len=Math.hypot(nr[0],nr[1],nr[2])||1;
        nr.map(function(x){return x/len;}).concat(t[0],t[1],t[2]).forEach(function(x,j){out.setFloat32(84+i*50+j*4,x,true);});
      });
      return new Blob([out],{type:"model/stl"});
    }
    var lines=["# Quake map geometry, Z up, game units"].concat(points.map(function(p){return "v "+p.join(" ");}));
    groups.forEach(function(g,m){
      lines.push("o "+(m?"model_"+m:"world"));
      var last=null;
      g.forEach(function(f){
        if(f.texture&&f.texture!==last){lines.push("usemtl "+f.texture);last=f.texture;}
        lines.push("f "+f.loop.map(function(i){return i+1;}).join(" "));
      });
    });
    return new Blob([lines.join("\n")+"\n"],{type:"model/obj"});
  };
})();
