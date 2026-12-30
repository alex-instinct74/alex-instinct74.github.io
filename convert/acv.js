// Photoshop curves presets (.acv): the composite and red, green and blue curves become a
// 256-step .cube table or a before/after preview, computed on this device.
(function(){
  const bad=m=>{throw Error(m||'This is not a readable Photoshop curves file.');};
  function read(buf){
    const d=new DataView(buf);let p=0;
    const u16=()=>{if(p+2>d.byteLength)bad('This curves file is cut short.');const v=d.getUint16(p);p+=2;return v;};
    const version=u16();if(version!==1&&version!==4)bad();
    const count=u16();if(count<1||count>32)bad();
    const curves=[];
    for(let c=0;c<count;c++){
      const n=u16();if(n<2||n>19)bad();
      const pts=[];
      for(let i=0;i<n;i++){const y=u16(),x=u16();if(x>255||y>255||(i&&x<=pts[i-1][0]))bad();pts.push([x,y]);}
      curves.push(pts);
    }
    return curves;
  }
  // natural cubic spline through the points, flat beyond the first and last, as 256 whole levels
  function table(pts){
    const n=pts.length,m=new Array(n).fill(0),u=new Array(n).fill(0);
    for(let i=1;i<n-1;i++){
      const [x0,y0]=pts[i-1],[x,y]=pts[i],[x1,y1]=pts[i+1],s=(x-x0)/(x1-x0),q=s*m[i-1]+2;
      m[i]=(s-1)/q;
      u[i]=(6*((y1-y)/(x1-x)-(y-y0)/(x-x0))/(x1-x0)-s*u[i-1])/q;
    }
    for(let i=n-2;i>0;i--)m[i]=m[i]*m[i+1]+u[i];
    m[0]=m[n-1]=0;
    const out=[];
    for(let x=0,k=0;x<256;x++){
      let v;
      if(x<=pts[0][0])v=pts[0][1];
      else if(x>=pts[n-1][0])v=pts[n-1][1];
      else{
        while(x>pts[k+1][0])k++;
        const [x0,y0]=pts[k],[x1,y1]=pts[k+1],h=x1-x0,a=(x1-x)/h,b=(x-x0)/h;
        v=a*y0+b*y1+((a*a*a-a)*m[k]+(b*b*b-b)*m[k+1])*h*h/6;
      }
      out.push(Math.max(0,Math.min(255,Math.round(v))));
    }
    return out;
  }
  window.ConvertAcv=async function(file,target){
    if(file.size>65536)bad();
    const curves=read(await file.arrayBuffer()).map(table);
    const identity=[...Array(256).keys()],[all,r,g,b]=[0,1,2,3].map(i=>curves[i]||identity);
    const lines=['TITLE "'+file.name.replace(/\.acv$/i,'').replace(/["\r\n]/g,"'")+'"','LUT_1D_SIZE 256'];
    for(let i=0;i<256;i++)lines.push([r,g,b].map(c=>+(all[c[i]]/255).toFixed(6)).join(' '));
    const text=lines.join('\n')+'\n';
    if(target==='cube')return new Blob([text],{type:'text/plain'});
    return window.ConvertLut(new File([text],'table.cube'),'cube','png');
  };
})();
