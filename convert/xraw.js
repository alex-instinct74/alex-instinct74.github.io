// MagicaVoxel XRAW voxel exports to PLY, OBJ or STL, read on this device
(function(){
  function fail(m){throw new Error(m);}
  // each face: neighbour step, then four corners counter-clockwise seen from outside
  var FACES=[
    [-1,0,0,[[0,0,0],[0,0,1],[0,1,1],[0,1,0]]],[1,0,0,[[1,0,0],[1,1,0],[1,1,1],[1,0,1]]],
    [0,-1,0,[[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],[0,1,0,[[0,1,0],[0,1,1],[1,1,1],[1,1,0]]],
    [0,0,-1,[[0,0,0],[0,1,0],[1,1,0],[1,0,0]]],[0,0,1,[[0,0,1],[1,0,1],[1,1,1],[0,1,1]]]];
  window.ConvertXraw=async function(file,target){
    if(file.size>64*1024*1024)fail("This voxel file is too large to read here.");
    var u=new Uint8Array(await file.arrayBuffer()), v=new DataView(u.buffer);
    if(u.length<24||String.fromCharCode(u[0],u[1],u[2],u[3])!=="XRAW")fail("This is not an XRAW voxel file.");
    var type=u[4], ch=u[5], bpc=u[6], bpi=u[7], w=v.getInt32(8,true), h=v.getInt32(12,true), d=v.getInt32(16,true), nc=v.getInt32(20,true);
    if(type!==0||bpc!==8||(ch!==3&&ch!==4)||(bpi!==8&&bpi!==16))fail("This page reads palette XRAW files with 8-bit RGB or RGBA colors only.");
    if(w<1||h<1||d<1||w>1024||h>1024||d>1024||w*h*d>1<<25||nc<1||nc>65536)fail("This voxel grid is empty, damaged or too large.");
    var cells=w*h*d, bytes=bpi/8, pal=24+cells*bytes;
    if(u.length!==pal+nc*ch)fail("This XRAW file is cut off or has extra data.");
    var grid=new Uint16Array(cells);
    for(var i=0;i<cells;i++){grid[i]=bytes===1?u[24+i]:v.getUint16(24+i*2,true);if(grid[i]>=nc)fail("A voxel uses a color outside the palette.");}
    var verts=[], colors=[], quads=[], seen=new Map();
    function vert(x,y,z,c){
      var key=((z*(h+1)+y)*(w+1)+x)*65536+c, n=seen.get(key);
      if(n===undefined){n=verts.length;seen.set(key,n);verts.push([x,y,z]);colors.push(c);}
      return n;
    }
    for(var z=0,o=0;z<d;z++)for(var y=0;y<h;y++)for(var x=0;x<w;x++,o++){
      var c=grid[o]; if(!c)continue;
      for(var f=0;f<6;f++){
        var F=FACES[f], a=x+F[0], b=y+F[1], e=z+F[2];
        if(a>=0&&a<w&&b>=0&&b<h&&e>=0&&e<d&&grid[(e*h+b)*w+a])continue;
        quads.push(F[3].map(function(p){return vert(x+p[0],y+p[1],z+p[2],c);}));
        if(quads.length>600000)fail("This model has too many surface faces to build in the browser.");
      }
    }
    if(!quads.length)fail("This voxel file is empty.");
    function rgb(c){var at=pal+c*ch;return [u[at],u[at+1],u[at+2]];}
    if(target==="stl"){
      var out=new DataView(new ArrayBuffer(84+quads.length*100));out.setUint32(80,quads.length*2,true);
      var k=84;
      quads.forEach(function(q){
        [[q[0],q[1],q[2]],[q[0],q[2],q[3]]].forEach(function(t){
          var A=verts[t[0]],B=verts[t[1]],C=verts[t[2]], p=[B[0]-A[0],B[1]-A[1],B[2]-A[2]], r=[C[0]-A[0],C[1]-A[1],C[2]-A[2]];
          [p[1]*r[2]-p[2]*r[1],p[2]*r[0]-p[0]*r[2],p[0]*r[1]-p[1]*r[0]].concat(A,B,C).forEach(function(n){out.setFloat32(k,n,true);k+=4;});
          k+=2;
        });
      });
      return new Blob([out],{type:"model/stl"});
    }
    var lines=[];
    if(target==="ply"){
      lines.push("ply","format ascii 1.0","element vertex "+verts.length,"property float x","property float y","property float z","property uchar red","property uchar green","property uchar blue","element face "+quads.length,"property list uchar int vertex_indices","end_header");
      verts.forEach(function(p,i){lines.push(p.join(" ")+" "+rgb(colors[i]).join(" "));});
      quads.forEach(function(q){lines.push("4 "+q.join(" "));});
    }else{
      lines.push("# voxel surface, Z up, vertex colors after the position");
      verts.forEach(function(p,i){lines.push("v "+p.join(" ")+" "+rgb(colors[i]).map(function(n){return +(n/255).toFixed(6);}).join(" "));});
      quads.forEach(function(q){lines.push("f "+q.map(function(n){return n+1;}).join(" "));});
    }
    return new Blob([lines.join("\n")+"\n"],{type:"text/plain"});
  };
})();
