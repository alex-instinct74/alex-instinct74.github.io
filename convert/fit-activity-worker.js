/* Locally bundled fit-file-parser 7.1.0 (MIT), for decoding FIT activities. https://github.com/jimmykane/fit-parser
The MIT License (MIT)

Copyright (c) 2015 Pierre Jacquier
http://pierrejacquier.com | @pierremtb

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.



The MIT License (MIT)

Copyright (c) Feross Aboukhadijeh, and other contributors.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


The MIT License (MIT)

Copyright (c) 2014 Jameson Little

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


Copyright 2008 Fair Oaks Labs, Inc.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

*/
import{a as it,b as xn,c as vt,d as At,e as Bt,f as Nt,g as Mt}from"./fit-profile-H4QMYGNC.js";var Dt=it(Ye=>{"use strict";Ye.byteLength=Tn;Ye.toByteArray=Un;Ye.fromByteArray=Bn;var te=[],Y=[],bn=typeof Uint8Array<"u"?Uint8Array:Array,st="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123\
456789+/";for(me=0,St=st.length;me<St;++me)te[me]=st[me],Y[st.charCodeAt(me)]=me;var me,St;Y[45]=62;Y[95]=63;function Rt(n){var e=n.length;if(e%4>0)throw new Error("Invalid string. Length must be a mu\
ltiple of 4");var t=n.indexOf("=");t===-1&&(t=e);var r=t===e?0:4-t%4;return[t,r]}function Tn(n){var e=Rt(n),t=e[0],r=e[1];return(t+r)*3/4-r}function En(n,e,t){return(e+t)*3/4-t}function Un(n){var e,t=Rt(
n),r=t[0],i=t[1],s=new bn(En(n,r,i)),o=0,a=i>0?r-4:r,u;for(u=0;u<a;u+=4)e=Y[n.charCodeAt(u)]<<18|Y[n.charCodeAt(u+1)]<<12|Y[n.charCodeAt(u+2)]<<6|Y[n.charCodeAt(u+3)],s[o++]=e>>16&255,s[o++]=e>>8&255,
s[o++]=e&255;return i===2&&(e=Y[n.charCodeAt(u)]<<2|Y[n.charCodeAt(u+1)]>>4,s[o++]=e&255),i===1&&(e=Y[n.charCodeAt(u)]<<10|Y[n.charCodeAt(u+1)]<<4|Y[n.charCodeAt(u+2)]>>2,s[o++]=e>>8&255,s[o++]=e&255),
s}function vn(n){return te[n>>18&63]+te[n>>12&63]+te[n>>6&63]+te[n&63]}function An(n,e,t){for(var r,i=[],s=e;s<t;s+=3)r=(n[s]<<16&16711680)+(n[s+1]<<8&65280)+(n[s+2]&255),i.push(vn(r));return i.join("")}
function Bn(n){for(var e,t=n.length,r=t%3,i=[],s=16383,o=0,a=t-r;o<a;o+=s)i.push(An(n,o,o+s>a?a:o+s));return r===1?(e=n[t-1],i.push(te[e>>2]+te[e<<4&63]+"==")):r===2&&(e=(n[t-2]<<8)+n[t-1],i.push(te[e>>
10]+te[e>>4&63]+te[e<<2&63]+"=")),i.join("")}});var Ct=it(ot=>{ot.read=function(n,e,t,r,i){var s,o,a=i*8-r-1,u=(1<<a)-1,l=u>>1,f=-7,p=t?i-1:0,F=t?-1:1,b=n[e+p];for(p+=F,s=b&(1<<-f)-1,b>>=-f,f+=a;f>0;s=s*256+n[e+p],p+=F,f-=8);for(o=s&(1<<-f)-1,s>>=-f,
f+=r;f>0;o=o*256+n[e+p],p+=F,f-=8);if(s===0)s=1-l;else{if(s===u)return o?NaN:(b?-1:1)*(1/0);o=o+Math.pow(2,r),s=s-l}return(b?-1:1)*o*Math.pow(2,s-r)};ot.write=function(n,e,t,r,i,s){var o,a,u,l=s*8-i-1,
f=(1<<l)-1,p=f>>1,F=i===23?Math.pow(2,-24)-Math.pow(2,-77):0,b=r?0:s-1,M=r?1:-1,V=e<0||e===0&&1/e<0?1:0;for(e=Math.abs(e),isNaN(e)||e===1/0?(a=isNaN(e)?1:0,o=f):(o=Math.floor(Math.log(e)/Math.LN2),e*(u=
Math.pow(2,-o))<1&&(o--,u*=2),o+p>=1?e+=F/u:e+=F*Math.pow(2,1-p),e*u>=2&&(o++,u/=2),o+p>=f?(a=0,o=f):o+p>=1?(a=(e*u-1)*Math.pow(2,i),o=o+p):(a=e*Math.pow(2,p-1)*Math.pow(2,i),o=0));i>=8;n[t+b]=a&255,b+=
M,a/=256,i-=8);for(o=o<<i|a,l+=i;l>0;n[t+b]=o&255,b+=M,o/=256,l-=8);n[t+b-M]|=V*128}});var Kt=it(Ne=>{"use strict";var at=Dt(),Ae=Ct(),zt=typeof Symbol=="function"&&typeof Symbol.for=="function"?Symbol.for("nodejs.util.inspect.custom"):null;Ne.Buffer=c;Ne.SlowBuffer=Cn;Ne.INSPECT_MAX_BYTES=
50;var Ze=2147483647;Ne.kMaxLength=Ze;c.TYPED_ARRAY_SUPPORT=Nn();!c.TYPED_ARRAY_SUPPORT&&typeof console<"u"&&typeof console.error=="function"&&console.error("This browser lacks typed array (Uint8Array\
) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support.");function Nn(){try{let n=new Uint8Array(1),e={foo:function(){return 42}};return Object.setPrototypeOf(
e,Uint8Array.prototype),Object.setPrototypeOf(n,e),n.foo()===42}catch{return!1}}Object.defineProperty(c.prototype,"parent",{enumerable:!0,get:function(){if(c.isBuffer(this))return this.buffer}});Object.
defineProperty(c.prototype,"offset",{enumerable:!0,get:function(){if(c.isBuffer(this))return this.byteOffset}});function oe(n){if(n>Ze)throw new RangeError('The value "'+n+'" is invalid for option "si\
ze"');let e=new Uint8Array(n);return Object.setPrototypeOf(e,c.prototype),e}function c(n,e,t){if(typeof n=="number"){if(typeof e=="string")throw new TypeError('The "string" argument must be of type st\
ring. Received type number');return ft(n)}return $t(n,e,t)}c.poolSize=8192;function $t(n,e,t){if(typeof n=="string")return Sn(n,e);if(ArrayBuffer.isView(n))return Rn(n);if(n==null)throw new TypeError(
"The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type "+typeof n);if(ne(n,ArrayBuffer)||n&&ne(n.buffer,ArrayBuffer)||typeof SharedArrayBuffer<
"u"&&(ne(n,SharedArrayBuffer)||n&&ne(n.buffer,SharedArrayBuffer)))return ct(n,e,t);if(typeof n=="number")throw new TypeError('The "value" argument must not be of type number. Received type number');let r=n.
valueOf&&n.valueOf();if(r!=null&&r!==n)return c.from(r,e,t);let i=Dn(n);if(i)return i;if(typeof Symbol<"u"&&Symbol.toPrimitive!=null&&typeof n[Symbol.toPrimitive]=="function")return c.from(n[Symbol.toPrimitive](
"string"),e,t);throw new TypeError("The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type "+typeof n)}c.from=function(n,e,t){return $t(n,e,t)};
Object.setPrototypeOf(c.prototype,Uint8Array.prototype);Object.setPrototypeOf(c,Uint8Array);function Pt(n){if(typeof n!="number")throw new TypeError('"size" argument must be of type number');if(n<0)throw new RangeError(
'The value "'+n+'" is invalid for option "size"')}function Mn(n,e,t){return Pt(n),n<=0?oe(n):e!==void 0?typeof t=="string"?oe(n).fill(e,t):oe(n).fill(e):oe(n)}c.alloc=function(n,e,t){return Mn(n,e,t)};
function ft(n){return Pt(n),oe(n<0?0:pt(n)|0)}c.allocUnsafe=function(n){return ft(n)};c.allocUnsafeSlow=function(n){return ft(n)};function Sn(n,e){if((typeof e!="string"||e==="")&&(e="utf8"),!c.isEncoding(
e))throw new TypeError("Unknown encoding: "+e);let t=Vt(n,e)|0,r=oe(t),i=r.write(n,e);return i!==t&&(r=r.slice(0,i)),r}function ut(n){let e=n.length<0?0:pt(n.length)|0,t=oe(e);for(let r=0;r<e;r+=1)t[r]=
n[r]&255;return t}function Rn(n){if(ne(n,Uint8Array)){let e=new Uint8Array(n);return ct(e.buffer,e.byteOffset,e.byteLength)}return ut(n)}function ct(n,e,t){if(e<0||n.byteLength<e)throw new RangeError(
'"offset" is outside of buffer bounds');if(n.byteLength<e+(t||0))throw new RangeError('"length" is outside of buffer bounds');let r;return e===void 0&&t===void 0?r=new Uint8Array(n):t===void 0?r=new Uint8Array(
n,e):r=new Uint8Array(n,e,t),Object.setPrototypeOf(r,c.prototype),r}function Dn(n){if(c.isBuffer(n)){let e=pt(n.length)|0,t=oe(e);return t.length===0||n.copy(t,0,0,e),t}if(n.length!==void 0)return typeof n.
length!="number"||ht(n.length)?oe(0):ut(n);if(n.type==="Buffer"&&Array.isArray(n.data))return ut(n.data)}function pt(n){if(n>=Ze)throw new RangeError("Attempt to allocate Buffer larger than maximum si\
ze: 0x"+Ze.toString(16)+" bytes");return n|0}function Cn(n){return+n!=n&&(n=0),c.alloc(+n)}c.isBuffer=function(e){return e!=null&&e._isBuffer===!0&&e!==c.prototype};c.compare=function(e,t){if(ne(e,Uint8Array)&&
(e=c.from(e,e.offset,e.byteLength)),ne(t,Uint8Array)&&(t=c.from(t,t.offset,t.byteLength)),!c.isBuffer(e)||!c.isBuffer(t))throw new TypeError('The "buf1", "buf2" arguments must be one of type Buffer or\
 Uint8Array');if(e===t)return 0;let r=e.length,i=t.length;for(let s=0,o=Math.min(r,i);s<o;++s)if(e[s]!==t[s]){r=e[s],i=t[s];break}return r<i?-1:i<r?1:0};c.isEncoding=function(e){switch(String(e).toLowerCase()){case"\
hex":case"utf8":case"utf-8":case"ascii":case"latin1":case"binary":case"base64":case"ucs2":case"ucs-2":case"utf16le":case"utf-16le":return!0;default:return!1}};c.concat=function(e,t){if(!Array.isArray(
e))throw new TypeError('"list" argument must be an Array of Buffers');if(e.length===0)return c.alloc(0);let r;if(t===void 0)for(t=0,r=0;r<e.length;++r)t+=e[r].length;let i=c.allocUnsafe(t),s=0;for(r=0;r<
e.length;++r){let o=e[r];if(ne(o,Uint8Array))s+o.length>i.length?(c.isBuffer(o)||(o=c.from(o)),o.copy(i,s)):Uint8Array.prototype.set.call(i,o,s);else if(c.isBuffer(o))o.copy(i,s);else throw new TypeError(
'"list" argument must be an Array of Buffers');s+=o.length}return i};function Vt(n,e){if(c.isBuffer(n))return n.length;if(ArrayBuffer.isView(n)||ne(n,ArrayBuffer))return n.byteLength;if(typeof n!="str\
ing")throw new TypeError('The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type '+typeof n);let t=n.length,r=arguments.length>2&&arguments[2]===!0;if(!r&&t===0)return 0;
let i=!1;for(;;)switch(e){case"ascii":case"latin1":case"binary":return t;case"utf8":case"utf-8":return lt(n).length;case"ucs2":case"ucs-2":case"utf16le":case"utf-16le":return t*2;case"hex":return t>>>
1;case"base64":return Jt(n).length;default:if(i)return r?-1:lt(n).length;e=(""+e).toLowerCase(),i=!0}}c.byteLength=Vt;function zn(n,e,t){let r=!1;if((e===void 0||e<0)&&(e=0),e>this.length||((t===void 0||
t>this.length)&&(t=this.length),t<=0)||(t>>>=0,e>>>=0,t<=e))return"";for(n||(n="utf8");;)switch(n){case"hex":return Gn(this,e,t);case"utf8":case"utf-8":return Xt(this,e,t);case"ascii":return Xn(this,e,
t);case"latin1":case"binary":return Hn(this,e,t);case"base64":return Vn(this,e,t);case"ucs2":case"ucs-2":case"utf16le":case"utf-16le":return qn(this,e,t);default:if(r)throw new TypeError("Unknown enco\
ding: "+n);n=(n+"").toLowerCase(),r=!0}}c.prototype._isBuffer=!0;function ge(n,e,t){let r=n[e];n[e]=n[t],n[t]=r}c.prototype.swap16=function(){let e=this.length;if(e%2!==0)throw new RangeError("Buffer \
size must be a multiple of 16-bits");for(let t=0;t<e;t+=2)ge(this,t,t+1);return this};c.prototype.swap32=function(){let e=this.length;if(e%4!==0)throw new RangeError("Buffer size must be a multiple of\
 32-bits");for(let t=0;t<e;t+=4)ge(this,t,t+3),ge(this,t+1,t+2);return this};c.prototype.swap64=function(){let e=this.length;if(e%8!==0)throw new RangeError("Buffer size must be a multiple of 64-bits");
for(let t=0;t<e;t+=8)ge(this,t,t+7),ge(this,t+1,t+6),ge(this,t+2,t+5),ge(this,t+3,t+4);return this};c.prototype.toString=function(){let e=this.length;return e===0?"":arguments.length===0?Xt(this,0,e):
zn.apply(this,arguments)};c.prototype.toLocaleString=c.prototype.toString;c.prototype.equals=function(e){if(!c.isBuffer(e))throw new TypeError("Argument must be a Buffer");return this===e?!0:c.compare(
this,e)===0};c.prototype.inspect=function(){let e="",t=Ne.INSPECT_MAX_BYTES;return e=this.toString("hex",0,t).replace(/(.{2})/g,"$1 ").trim(),this.length>t&&(e+=" ... "),"<Buffer "+e+">"};zt&&(c.prototype[zt]=
c.prototype.inspect);c.prototype.compare=function(e,t,r,i,s){if(ne(e,Uint8Array)&&(e=c.from(e,e.offset,e.byteLength)),!c.isBuffer(e))throw new TypeError('The "target" argument must be one of type Buff\
er or Uint8Array. Received type '+typeof e);if(t===void 0&&(t=0),r===void 0&&(r=e?e.length:0),i===void 0&&(i=0),s===void 0&&(s=this.length),t<0||r>e.length||i<0||s>this.length)throw new RangeError("ou\
t of range index");if(i>=s&&t>=r)return 0;if(i>=s)return-1;if(t>=r)return 1;if(t>>>=0,r>>>=0,i>>>=0,s>>>=0,this===e)return 0;let o=s-i,a=r-t,u=Math.min(o,a),l=this.slice(i,s),f=e.slice(t,r);for(let p=0;p<
u;++p)if(l[p]!==f[p]){o=l[p],a=f[p];break}return o<a?-1:a<o?1:0};function jt(n,e,t,r,i){if(n.length===0)return-1;if(typeof t=="string"?(r=t,t=0):t>2147483647?t=2147483647:t<-2147483648&&(t=-2147483648),
t=+t,ht(t)&&(t=i?0:n.length-1),t<0&&(t=n.length+t),t>=n.length){if(i)return-1;t=n.length-1}else if(t<0)if(i)t=0;else return-1;if(typeof e=="string"&&(e=c.from(e,r)),c.isBuffer(e))return e.length===0?-1:
Ot(n,e,t,r,i);if(typeof e=="number")return e=e&255,typeof Uint8Array.prototype.indexOf=="function"?i?Uint8Array.prototype.indexOf.call(n,e,t):Uint8Array.prototype.lastIndexOf.call(n,e,t):Ot(n,[e],t,r,
i);throw new TypeError("val must be string, number or Buffer")}function Ot(n,e,t,r,i){let s=1,o=n.length,a=e.length;if(r!==void 0&&(r=String(r).toLowerCase(),r==="ucs2"||r==="ucs-2"||r==="utf16le"||r===
"utf-16le")){if(n.length<2||e.length<2)return-1;s=2,o/=2,a/=2,t/=2}function u(f,p){return s===1?f[p]:f.readUInt16BE(p*s)}let l;if(i){let f=-1;for(l=t;l<o;l++)if(u(n,l)===u(e,f===-1?0:l-f)){if(f===-1&&
(f=l),l-f+1===a)return f*s}else f!==-1&&(l-=l-f),f=-1}else for(t+a>o&&(t=o-a),l=t;l>=0;l--){let f=!0;for(let p=0;p<a;p++)if(u(n,l+p)!==u(e,p)){f=!1;break}if(f)return l}return-1}c.prototype.includes=function(e,t,r){
return this.indexOf(e,t,r)!==-1};c.prototype.indexOf=function(e,t,r){return jt(this,e,t,r,!0)};c.prototype.lastIndexOf=function(e,t,r){return jt(this,e,t,r,!1)};function On(n,e,t,r){t=Number(t)||0;let i=n.
length-t;r?(r=Number(r),r>i&&(r=i)):r=i;let s=e.length;r>s/2&&(r=s/2);let o;for(o=0;o<r;++o){let a=parseInt(e.substr(o*2,2),16);if(ht(a))return o;n[t+o]=a}return o}function kn(n,e,t,r){return Je(lt(e,
n.length-t),n,t,r)}function Ln(n,e,t,r){return Je(Jn(e),n,t,r)}function $n(n,e,t,r){return Je(Jt(e),n,t,r)}function Pn(n,e,t,r){return Je(Kn(e,n.length-t),n,t,r)}c.prototype.write=function(e,t,r,i){if(t===
void 0)i="utf8",r=this.length,t=0;else if(r===void 0&&typeof t=="string")i=t,r=this.length,t=0;else if(isFinite(t))t=t>>>0,isFinite(r)?(r=r>>>0,i===void 0&&(i="utf8")):(i=r,r=void 0);else throw new Error(
"Buffer.write(string, encoding, offset[, length]) is no longer supported");let s=this.length-t;if((r===void 0||r>s)&&(r=s),e.length>0&&(r<0||t<0)||t>this.length)throw new RangeError("Attempt to write \
outside buffer bounds");i||(i="utf8");let o=!1;for(;;)switch(i){case"hex":return On(this,e,t,r);case"utf8":case"utf-8":return kn(this,e,t,r);case"ascii":case"latin1":case"binary":return Ln(this,e,t,r);case"\
base64":return $n(this,e,t,r);case"ucs2":case"ucs-2":case"utf16le":case"utf-16le":return Pn(this,e,t,r);default:if(o)throw new TypeError("Unknown encoding: "+i);i=(""+i).toLowerCase(),o=!0}};c.prototype.
toJSON=function(){return{type:"Buffer",data:Array.prototype.slice.call(this._arr||this,0)}};function Vn(n,e,t){return e===0&&t===n.length?at.fromByteArray(n):at.fromByteArray(n.slice(e,t))}function Xt(n,e,t){
t=Math.min(n.length,t);let r=[],i=e;for(;i<t;){let s=n[i],o=null,a=s>239?4:s>223?3:s>191?2:1;if(i+a<=t){let u,l,f,p;switch(a){case 1:s<128&&(o=s);break;case 2:u=n[i+1],(u&192)===128&&(p=(s&31)<<6|u&63,
p>127&&(o=p));break;case 3:u=n[i+1],l=n[i+2],(u&192)===128&&(l&192)===128&&(p=(s&15)<<12|(u&63)<<6|l&63,p>2047&&(p<55296||p>57343)&&(o=p));break;case 4:u=n[i+1],l=n[i+2],f=n[i+3],(u&192)===128&&(l&192)===
128&&(f&192)===128&&(p=(s&15)<<18|(u&63)<<12|(l&63)<<6|f&63,p>65535&&p<1114112&&(o=p))}}o===null?(o=65533,a=1):o>65535&&(o-=65536,r.push(o>>>10&1023|55296),o=56320|o&1023),r.push(o),i+=a}return jn(r)}
var kt=4096;function jn(n){let e=n.length;if(e<=kt)return String.fromCharCode.apply(String,n);let t="",r=0;for(;r<e;)t+=String.fromCharCode.apply(String,n.slice(r,r+=kt));return t}function Xn(n,e,t){let r="";
t=Math.min(n.length,t);for(let i=e;i<t;++i)r+=String.fromCharCode(n[i]&127);return r}function Hn(n,e,t){let r="";t=Math.min(n.length,t);for(let i=e;i<t;++i)r+=String.fromCharCode(n[i]);return r}function Gn(n,e,t){
let r=n.length;(!e||e<0)&&(e=0),(!t||t<0||t>r)&&(t=r);let i="";for(let s=e;s<t;++s)i+=Qn[n[s]];return i}function qn(n,e,t){let r=n.slice(e,t),i="";for(let s=0;s<r.length-1;s+=2)i+=String.fromCharCode(
r[s]+r[s+1]*256);return i}c.prototype.slice=function(e,t){let r=this.length;e=~~e,t=t===void 0?r:~~t,e<0?(e+=r,e<0&&(e=0)):e>r&&(e=r),t<0?(t+=r,t<0&&(t=0)):t>r&&(t=r),t<e&&(t=e);let i=this.subarray(e,
t);return Object.setPrototypeOf(i,c.prototype),i};function z(n,e,t){if(n%1!==0||n<0)throw new RangeError("offset is not uint");if(n+e>t)throw new RangeError("Trying to access beyond buffer length")}c.
prototype.readUintLE=c.prototype.readUIntLE=function(e,t,r){e=e>>>0,t=t>>>0,r||z(e,t,this.length);let i=this[e],s=1,o=0;for(;++o<t&&(s*=256);)i+=this[e+o]*s;return i};c.prototype.readUintBE=c.prototype.
readUIntBE=function(e,t,r){e=e>>>0,t=t>>>0,r||z(e,t,this.length);let i=this[e+--t],s=1;for(;t>0&&(s*=256);)i+=this[e+--t]*s;return i};c.prototype.readUint8=c.prototype.readUInt8=function(e,t){return e=
e>>>0,t||z(e,1,this.length),this[e]};c.prototype.readUint16LE=c.prototype.readUInt16LE=function(e,t){return e=e>>>0,t||z(e,2,this.length),this[e]|this[e+1]<<8};c.prototype.readUint16BE=c.prototype.readUInt16BE=
function(e,t){return e=e>>>0,t||z(e,2,this.length),this[e]<<8|this[e+1]};c.prototype.readUint32LE=c.prototype.readUInt32LE=function(e,t){return e=e>>>0,t||z(e,4,this.length),(this[e]|this[e+1]<<8|this[e+
2]<<16)+this[e+3]*16777216};c.prototype.readUint32BE=c.prototype.readUInt32BE=function(e,t){return e=e>>>0,t||z(e,4,this.length),this[e]*16777216+(this[e+1]<<16|this[e+2]<<8|this[e+3])};c.prototype.readBigUInt64LE=
fe(function(e){e=e>>>0,Be(e,"offset");let t=this[e],r=this[e+7];(t===void 0||r===void 0)&&Le(e,this.length-8);let i=t+this[++e]*2**8+this[++e]*2**16+this[++e]*2**24,s=this[++e]+this[++e]*2**8+this[++e]*
2**16+r*2**24;return BigInt(i)+(BigInt(s)<<BigInt(32))});c.prototype.readBigUInt64BE=fe(function(e){e=e>>>0,Be(e,"offset");let t=this[e],r=this[e+7];(t===void 0||r===void 0)&&Le(e,this.length-8);let i=t*
2**24+this[++e]*2**16+this[++e]*2**8+this[++e],s=this[++e]*2**24+this[++e]*2**16+this[++e]*2**8+r;return(BigInt(i)<<BigInt(32))+BigInt(s)});c.prototype.readIntLE=function(e,t,r){e=e>>>0,t=t>>>0,r||z(e,
t,this.length);let i=this[e],s=1,o=0;for(;++o<t&&(s*=256);)i+=this[e+o]*s;return s*=128,i>=s&&(i-=Math.pow(2,8*t)),i};c.prototype.readIntBE=function(e,t,r){e=e>>>0,t=t>>>0,r||z(e,t,this.length);let i=t,
s=1,o=this[e+--i];for(;i>0&&(s*=256);)o+=this[e+--i]*s;return s*=128,o>=s&&(o-=Math.pow(2,8*t)),o};c.prototype.readInt8=function(e,t){return e=e>>>0,t||z(e,1,this.length),this[e]&128?(255-this[e]+1)*-1:
this[e]};c.prototype.readInt16LE=function(e,t){e=e>>>0,t||z(e,2,this.length);let r=this[e]|this[e+1]<<8;return r&32768?r|4294901760:r};c.prototype.readInt16BE=function(e,t){e=e>>>0,t||z(e,2,this.length);
let r=this[e+1]|this[e]<<8;return r&32768?r|4294901760:r};c.prototype.readInt32LE=function(e,t){return e=e>>>0,t||z(e,4,this.length),this[e]|this[e+1]<<8|this[e+2]<<16|this[e+3]<<24};c.prototype.readInt32BE=
function(e,t){return e=e>>>0,t||z(e,4,this.length),this[e]<<24|this[e+1]<<16|this[e+2]<<8|this[e+3]};c.prototype.readBigInt64LE=fe(function(e){e=e>>>0,Be(e,"offset");let t=this[e],r=this[e+7];(t===void 0||
r===void 0)&&Le(e,this.length-8);let i=this[e+4]+this[e+5]*2**8+this[e+6]*2**16+(r<<24);return(BigInt(i)<<BigInt(32))+BigInt(t+this[++e]*2**8+this[++e]*2**16+this[++e]*2**24)});c.prototype.readBigInt64BE=
fe(function(e){e=e>>>0,Be(e,"offset");let t=this[e],r=this[e+7];(t===void 0||r===void 0)&&Le(e,this.length-8);let i=(t<<24)+this[++e]*2**16+this[++e]*2**8+this[++e];return(BigInt(i)<<BigInt(32))+BigInt(
this[++e]*2**24+this[++e]*2**16+this[++e]*2**8+r)});c.prototype.readFloatLE=function(e,t){return e=e>>>0,t||z(e,4,this.length),Ae.read(this,e,!0,23,4)};c.prototype.readFloatBE=function(e,t){return e=e>>>
0,t||z(e,4,this.length),Ae.read(this,e,!1,23,4)};c.prototype.readDoubleLE=function(e,t){return e=e>>>0,t||z(e,8,this.length),Ae.read(this,e,!0,52,8)};c.prototype.readDoubleBE=function(e,t){return e=e>>>
0,t||z(e,8,this.length),Ae.read(this,e,!1,52,8)};function H(n,e,t,r,i,s){if(!c.isBuffer(n))throw new TypeError('"buffer" argument must be a Buffer instance');if(e>i||e<s)throw new RangeError('"value" \
argument is out of bounds');if(t+r>n.length)throw new RangeError("Index out of range")}c.prototype.writeUintLE=c.prototype.writeUIntLE=function(e,t,r,i){if(e=+e,t=t>>>0,r=r>>>0,!i){let a=Math.pow(2,8*
r)-1;H(this,e,t,r,a,0)}let s=1,o=0;for(this[t]=e&255;++o<r&&(s*=256);)this[t+o]=e/s&255;return t+r};c.prototype.writeUintBE=c.prototype.writeUIntBE=function(e,t,r,i){if(e=+e,t=t>>>0,r=r>>>0,!i){let a=Math.
pow(2,8*r)-1;H(this,e,t,r,a,0)}let s=r-1,o=1;for(this[t+s]=e&255;--s>=0&&(o*=256);)this[t+s]=e/o&255;return t+r};c.prototype.writeUint8=c.prototype.writeUInt8=function(e,t,r){return e=+e,t=t>>>0,r||H(
this,e,t,1,255,0),this[t]=e&255,t+1};c.prototype.writeUint16LE=c.prototype.writeUInt16LE=function(e,t,r){return e=+e,t=t>>>0,r||H(this,e,t,2,65535,0),this[t]=e&255,this[t+1]=e>>>8,t+2};c.prototype.writeUint16BE=
c.prototype.writeUInt16BE=function(e,t,r){return e=+e,t=t>>>0,r||H(this,e,t,2,65535,0),this[t]=e>>>8,this[t+1]=e&255,t+2};c.prototype.writeUint32LE=c.prototype.writeUInt32LE=function(e,t,r){return e=+e,
t=t>>>0,r||H(this,e,t,4,4294967295,0),this[t+3]=e>>>24,this[t+2]=e>>>16,this[t+1]=e>>>8,this[t]=e&255,t+4};c.prototype.writeUint32BE=c.prototype.writeUInt32BE=function(e,t,r){return e=+e,t=t>>>0,r||H(
this,e,t,4,4294967295,0),this[t]=e>>>24,this[t+1]=e>>>16,this[t+2]=e>>>8,this[t+3]=e&255,t+4};function Ht(n,e,t,r,i){Zt(e,r,i,n,t,7);let s=Number(e&BigInt(4294967295));n[t++]=s,s=s>>8,n[t++]=s,s=s>>8,
n[t++]=s,s=s>>8,n[t++]=s;let o=Number(e>>BigInt(32)&BigInt(4294967295));return n[t++]=o,o=o>>8,n[t++]=o,o=o>>8,n[t++]=o,o=o>>8,n[t++]=o,t}function Gt(n,e,t,r,i){Zt(e,r,i,n,t,7);let s=Number(e&BigInt(4294967295));
n[t+7]=s,s=s>>8,n[t+6]=s,s=s>>8,n[t+5]=s,s=s>>8,n[t+4]=s;let o=Number(e>>BigInt(32)&BigInt(4294967295));return n[t+3]=o,o=o>>8,n[t+2]=o,o=o>>8,n[t+1]=o,o=o>>8,n[t]=o,t+8}c.prototype.writeBigUInt64LE=fe(
function(e,t=0){return Ht(this,e,t,BigInt(0),BigInt("0xffffffffffffffff"))});c.prototype.writeBigUInt64BE=fe(function(e,t=0){return Gt(this,e,t,BigInt(0),BigInt("0xffffffffffffffff"))});c.prototype.writeIntLE=
function(e,t,r,i){if(e=+e,t=t>>>0,!i){let u=Math.pow(2,8*r-1);H(this,e,t,r,u-1,-u)}let s=0,o=1,a=0;for(this[t]=e&255;++s<r&&(o*=256);)e<0&&a===0&&this[t+s-1]!==0&&(a=1),this[t+s]=(e/o>>0)-a&255;return t+
r};c.prototype.writeIntBE=function(e,t,r,i){if(e=+e,t=t>>>0,!i){let u=Math.pow(2,8*r-1);H(this,e,t,r,u-1,-u)}let s=r-1,o=1,a=0;for(this[t+s]=e&255;--s>=0&&(o*=256);)e<0&&a===0&&this[t+s+1]!==0&&(a=1),
this[t+s]=(e/o>>0)-a&255;return t+r};c.prototype.writeInt8=function(e,t,r){return e=+e,t=t>>>0,r||H(this,e,t,1,127,-128),e<0&&(e=255+e+1),this[t]=e&255,t+1};c.prototype.writeInt16LE=function(e,t,r){return e=
+e,t=t>>>0,r||H(this,e,t,2,32767,-32768),this[t]=e&255,this[t+1]=e>>>8,t+2};c.prototype.writeInt16BE=function(e,t,r){return e=+e,t=t>>>0,r||H(this,e,t,2,32767,-32768),this[t]=e>>>8,this[t+1]=e&255,t+2};
c.prototype.writeInt32LE=function(e,t,r){return e=+e,t=t>>>0,r||H(this,e,t,4,2147483647,-2147483648),this[t]=e&255,this[t+1]=e>>>8,this[t+2]=e>>>16,this[t+3]=e>>>24,t+4};c.prototype.writeInt32BE=function(e,t,r){
return e=+e,t=t>>>0,r||H(this,e,t,4,2147483647,-2147483648),e<0&&(e=4294967295+e+1),this[t]=e>>>24,this[t+1]=e>>>16,this[t+2]=e>>>8,this[t+3]=e&255,t+4};c.prototype.writeBigInt64LE=fe(function(e,t=0){
return Ht(this,e,t,-BigInt("0x8000000000000000"),BigInt("0x7fffffffffffffff"))});c.prototype.writeBigInt64BE=fe(function(e,t=0){return Gt(this,e,t,-BigInt("0x8000000000000000"),BigInt("0x7ffffffffffff\
fff"))});function qt(n,e,t,r,i,s){if(t+r>n.length)throw new RangeError("Index out of range");if(t<0)throw new RangeError("Index out of range")}function Wt(n,e,t,r,i){return e=+e,t=t>>>0,i||qt(n,e,t,4,
34028234663852886e22,-34028234663852886e22),Ae.write(n,e,t,r,23,4),t+4}c.prototype.writeFloatLE=function(e,t,r){return Wt(this,e,t,!0,r)};c.prototype.writeFloatBE=function(e,t,r){return Wt(this,e,t,!1,
r)};function Yt(n,e,t,r,i){return e=+e,t=t>>>0,i||qt(n,e,t,8,17976931348623157e292,-17976931348623157e292),Ae.write(n,e,t,r,52,8),t+8}c.prototype.writeDoubleLE=function(e,t,r){return Yt(this,e,t,!0,r)};
c.prototype.writeDoubleBE=function(e,t,r){return Yt(this,e,t,!1,r)};c.prototype.copy=function(e,t,r,i){if(!c.isBuffer(e))throw new TypeError("argument should be a Buffer");if(r||(r=0),!i&&i!==0&&(i=this.
length),t>=e.length&&(t=e.length),t||(t=0),i>0&&i<r&&(i=r),i===r||e.length===0||this.length===0)return 0;if(t<0)throw new RangeError("targetStart out of bounds");if(r<0||r>=this.length)throw new RangeError(
"Index out of range");if(i<0)throw new RangeError("sourceEnd out of bounds");i>this.length&&(i=this.length),e.length-t<i-r&&(i=e.length-t+r);let s=i-r;return this===e&&typeof Uint8Array.prototype.copyWithin==
"function"?this.copyWithin(t,r,i):Uint8Array.prototype.set.call(e,this.subarray(r,i),t),s};c.prototype.fill=function(e,t,r,i){if(typeof e=="string"){if(typeof t=="string"?(i=t,t=0,r=this.length):typeof r==
"string"&&(i=r,r=this.length),i!==void 0&&typeof i!="string")throw new TypeError("encoding must be a string");if(typeof i=="string"&&!c.isEncoding(i))throw new TypeError("Unknown encoding: "+i);if(e.length===
1){let o=e.charCodeAt(0);(i==="utf8"&&o<128||i==="latin1")&&(e=o)}}else typeof e=="number"?e=e&255:typeof e=="boolean"&&(e=Number(e));if(t<0||this.length<t||this.length<r)throw new RangeError("Out of \
range index");if(r<=t)return this;t=t>>>0,r=r===void 0?this.length:r>>>0,e||(e=0);let s;if(typeof e=="number")for(s=t;s<r;++s)this[s]=e;else{let o=c.isBuffer(e)?e:c.from(e,i),a=o.length;if(a===0)throw new TypeError(
'The value "'+e+'" is invalid for argument "value"');for(s=0;s<r-t;++s)this[s+t]=o[s%a]}return this};var ve={};function dt(n,e,t){ve[n]=class extends t{constructor(){super(),Object.defineProperty(this,
"message",{value:e.apply(this,arguments),writable:!0,configurable:!0}),this.name=`${this.name} [${n}]`,this.stack,delete this.name}get code(){return n}set code(i){Object.defineProperty(this,"code",{configurable:!0,
enumerable:!0,value:i,writable:!0})}toString(){return`${this.name} [${n}]: ${this.message}`}}}dt("ERR_BUFFER_OUT_OF_BOUNDS",function(n){return n?`${n} is outside of buffer bounds`:"Attempt to access m\
emory outside buffer bounds"},RangeError);dt("ERR_INVALID_ARG_TYPE",function(n,e){return`The "${n}" argument must be of type number. Received type ${typeof e}`},TypeError);dt("ERR_OUT_OF_RANGE",function(n,e,t){
let r=`The value of "${n}" is out of range.`,i=t;return Number.isInteger(t)&&Math.abs(t)>2**32?i=Lt(String(t)):typeof t=="bigint"&&(i=String(t),(t>BigInt(2)**BigInt(32)||t<-(BigInt(2)**BigInt(32)))&&(i=
Lt(i)),i+="n"),r+=` It must be ${e}. Received ${i}`,r},RangeError);function Lt(n){let e="",t=n.length,r=n[0]==="-"?1:0;for(;t>=r+4;t-=3)e=`_${n.slice(t-3,t)}${e}`;return`${n.slice(0,t)}${e}`}function Wn(n,e,t){
Be(e,"offset"),(n[e]===void 0||n[e+t]===void 0)&&Le(e,n.length-(t+1))}function Zt(n,e,t,r,i,s){if(n>t||n<e){let o=typeof e=="bigint"?"n":"",a;throw s>3?e===0||e===BigInt(0)?a=`>= 0${o} and < 2${o} ** ${(s+
1)*8}${o}`:a=`>= -(2${o} ** ${(s+1)*8-1}${o}) and < 2 ** ${(s+1)*8-1}${o}`:a=`>= ${e}${o} and <= ${t}${o}`,new ve.ERR_OUT_OF_RANGE("value",a,n)}Wn(r,i,s)}function Be(n,e){if(typeof n!="number")throw new ve.
ERR_INVALID_ARG_TYPE(e,"number",n)}function Le(n,e,t){throw Math.floor(n)!==n?(Be(n,t),new ve.ERR_OUT_OF_RANGE(t||"offset","an integer",n)):e<0?new ve.ERR_BUFFER_OUT_OF_BOUNDS:new ve.ERR_OUT_OF_RANGE(
t||"offset",`>= ${t?1:0} and <= ${e}`,n)}var Yn=/[^+/0-9A-Za-z-_]/g;function Zn(n){if(n=n.split("=")[0],n=n.trim().replace(Yn,""),n.length<2)return"";for(;n.length%4!==0;)n=n+"=";return n}function lt(n,e){
e=e||1/0;let t,r=n.length,i=null,s=[];for(let o=0;o<r;++o){if(t=n.charCodeAt(o),t>55295&&t<57344){if(!i){if(t>56319){(e-=3)>-1&&s.push(239,191,189);continue}else if(o+1===r){(e-=3)>-1&&s.push(239,191,
189);continue}i=t;continue}if(t<56320){(e-=3)>-1&&s.push(239,191,189),i=t;continue}t=(i-55296<<10|t-56320)+65536}else i&&(e-=3)>-1&&s.push(239,191,189);if(i=null,t<128){if((e-=1)<0)break;s.push(t)}else if(t<
2048){if((e-=2)<0)break;s.push(t>>6|192,t&63|128)}else if(t<65536){if((e-=3)<0)break;s.push(t>>12|224,t>>6&63|128,t&63|128)}else if(t<1114112){if((e-=4)<0)break;s.push(t>>18|240,t>>12&63|128,t>>6&63|128,
t&63|128)}else throw new Error("Invalid code point")}return s}function Jn(n){let e=[];for(let t=0;t<n.length;++t)e.push(n.charCodeAt(t)&255);return e}function Kn(n,e){let t,r,i,s=[];for(let o=0;o<n.length&&
!((e-=2)<0);++o)t=n.charCodeAt(o),r=t>>8,i=t%256,s.push(i),s.push(r);return s}function Jt(n){return at.toByteArray(Zn(n))}function Je(n,e,t,r){let i;for(i=0;i<r&&!(i+t>=e.length||i>=n.length);++i)e[i+
t]=n[i];return i}function ne(n,e){return n instanceof e||n!=null&&n.constructor!=null&&n.constructor.name!=null&&n.constructor.name===e.name}function ht(n){return n!==n}var Qn=(function(){let n="01234\
56789abcdef",e=new Array(256);for(let t=0;t<16;++t){let r=t*16;for(let i=0;i<16;++i)e[r+i]=n[t]+n[i]}return e})();function fe(n){return typeof BigInt>"u"?er:n}function er(){throw new Error("BigInt not\
 supported")}});var fn=xn(Kt(),1);var mt=BigInt(0),Qt=BigInt(8),tr=BigInt(255),nr=BigInt("18446744073709551615"),rr=BigInt("18446744073709551616"),ir=-128,sr=127,or=-32768,ar=32767,ur=-2147483648,cr=2147483647,lr=BigInt("-922337203685\
4775808"),fr=BigInt("9223372036854775807"),g;(function(n){n[n.Enum=0]="Enum",n[n.Sint8=1]="Sint8",n[n.Uint8=2]="Uint8",n[n.String=7]="String",n[n.Uint8z=10]="Uint8z",n[n.Byte=13]="Byte",n[n.Sint16=131]=
"Sint16",n[n.Uint16=132]="Uint16",n[n.Sint32=133]="Sint32",n[n.Uint32=134]="Uint32",n[n.Float32=136]="Float32",n[n.Float64=137]="Float64",n[n.Uint16z=139]="Uint16z",n[n.Uint32z=140]="Uint32z",n[n.Sint64=
142]="Sint64",n[n.Uint64=143]="Uint64",n[n.Uint64z=144]="Uint64z"})(g||(g={}));var $e=class n{constructor(e={}){var t,r;this.data=[],this.activeDefinitions=new Map,this.protocolVersion=n.assertIntegerInRange(
(t=e.protocolVersion)!==null&&t!==void 0?t:32,0,255,"FIT protocol version"),this.profileVersion=n.assertIntegerInRange((r=e.profileVersion)!==null&&r!==void 0?r:21188,0,65535,"FIT profile version")}writeMessage(e,t,r=0){
this.validateMessage(e,t,r);let i=JSON.stringify({globalMessageNumber:e,fields:t.map(s=>this.getFieldDefinition(s))});return this.activeDefinitions.get(r)!==i&&(this.writeDefinition(r,e,t),this.activeDefinitions.
set(r,i)),this.writeUInt8(r),t.forEach(s=>this.writeFieldValue(s)),this}close(){if(this.data.length>4294967295)throw new RangeError("FIT data section cannot exceed 4294967295 bytes");let e=[14,this.protocolVersion,
this.profileVersion&255,this.profileVersion>>>8&255,this.data.length&255,this.data.length>>>8&255,this.data.length>>>16&255,this.data.length>>>24&255,46,70,73,84],t=n.calculateCRC(e),r=e.concat([t&255,
t>>>8&255],this.data),i=n.calculateCRC(r);return r.push(i&255,i>>>8&255),new Uint8Array(r)}static string(e){let t=new TextEncoder().encode(e);if(t.length>254)throw new RangeError("FIT string fields ca\
n contain at most 254 UTF-8 bytes plus the null terminator");let r=new Uint8Array(t.length+1);return r.set(t),r}static toFitTimestamp(e){if(!(e instanceof Date)||Number.isNaN(e.getTime()))throw new TypeError(
"FIT timestamp requires a valid Date");let t=Math.floor((e.getTime()-6310656e5)/1e3);return n.assertIntegerInRange(t,0,4294967295,"FIT timestamp")}static calculateCRC(e){let t=0;for(let r=0;r<e.length;r++){
let i=t^e[r];for(let s=0;s<8;s++)i=i&1?i>>>1^40961:i>>>1;t=i}return t}validateMessage(e,t,r){if(n.assertIntegerInRange(e,0,65535,"FIT global message number"),n.assertIntegerInRange(r,0,15,"FIT local m\
essage number"),!Array.isArray(t)||t.length>255)throw new RangeError("FIT message definitions support between 0 and 255 fields");t.forEach(i=>this.validateField(i))}validateField(e){if(!e||typeof e!="\
object")throw new TypeError("FIT field definitions must be objects");if(n.assertIntegerInRange(e.number,0,255,"FIT field number"),n.assertIntegerInRange(e.size,1,255,"FIT field size"),n.assertIntegerInRange(
e.baseType,0,255,"FIT base type"),!this.isSupportedBaseType(e.baseType))throw new RangeError(`Unsupported FIT base type ${e.baseType}`);if(e.value instanceof Uint8Array){if(e.value.length!==e.size)throw new RangeError(
`FIT field ${e.number} expected ${e.size} bytes, received ${e.value.length}`);let r=this.getBaseTypeSize(e.baseType);if(r&&e.size%r!==0)throw new RangeError(`FIT field ${e.number} size must be a multi\
ple of ${r}`);return}let t=this.getBaseTypeSize(e.baseType);if(t===void 0||e.size!==t)throw new RangeError(`FIT field ${e.number} has an invalid size for base type ${e.baseType}`);switch(e.baseType){case g.
Sint64:this.assertBigIntInRange(e.value,lr,fr,e.number);return;case g.Uint64:case g.Uint64z:this.assertBigIntInRange(e.value,mt,nr,e.number);return;case g.Sint8:this.assertNumberInRange(e.value,ir,sr,
e.number);return;case g.Sint16:this.assertNumberInRange(e.value,or,ar,e.number);return;case g.Sint32:this.assertNumberInRange(e.value,ur,cr,e.number);return;case g.Float32:if(typeof e.value!="number"||
!Number.isFinite(e.value))throw new RangeError(`FIT field ${e.number} requires a finite numeric value`);if(!Number.isFinite(Math.fround(e.value)))throw new RangeError(`FIT field ${e.number} must be re\
presentable as a finite float32`);return;case g.Float64:if(typeof e.value!="number"||!Number.isFinite(e.value))throw new RangeError(`FIT field ${e.number} requires a finite numeric value`);return;default:
this.assertNumberInRange(e.value,0,this.getUnsignedMaximum(e.baseType),e.number)}}assertNumberInRange(e,t,r,i){if(typeof e!="number"||!Number.isInteger(e)||e<t||e>r)throw new RangeError(`FIT field ${i}\
 must be an integer between ${t} and ${r}`)}assertBigIntInRange(e,t,r,i){if(typeof e!="bigint"||e<t||e>r)throw new RangeError(`FIT field ${i} must be a bigint between ${t} and ${r}`)}getUnsignedMaximum(e){
switch(e){case g.Enum:case g.Uint8:case g.Uint8z:case g.Byte:return 255;case g.Uint16:case g.Uint16z:return 65535;case g.Uint32:case g.Uint32z:return 4294967295;default:throw new RangeError(`Unsupport\
ed FIT base type ${e}`)}}getFieldDefinition(e){return{number:e.number,size:e.size,baseType:e.baseType}}writeDefinition(e,t,r){this.writeUInt8(64|e),this.writeUInt8(0),this.writeUInt8(0),this.writeUInt16(
t),this.writeUInt8(r.length),r.forEach(i=>{this.writeUInt8(i.number),this.writeUInt8(i.size),this.writeUInt8(i.baseType)})}writeFieldValue(e){if(e.value instanceof Uint8Array){e.value.forEach(t=>this.
writeUInt8(t));return}switch(e.baseType){case g.Enum:case g.Uint8:case g.Uint8z:case g.Byte:this.writeUInt8(e.value);return;case g.Sint8:this.writeInt8(e.value);return;case g.Uint16:case g.Uint16z:this.
writeUInt16(e.value);return;case g.Sint16:this.writeInt16(e.value);return;case g.Uint32:case g.Uint32z:this.writeUInt32(e.value);return;case g.Sint32:this.writeInt32(e.value);return;case g.Float32:this.
writeFloat32(e.value);return;case g.Float64:this.writeFloat64(e.value);return;case g.Sint64:this.writeInt64(e.value);return;case g.Uint64:case g.Uint64z:this.writeUInt64(e.value);return;default:throw new Error(
`Unsupported FIT base type ${e.baseType}`)}}getBaseTypeSize(e){switch(e){case g.Enum:case g.Sint8:case g.Uint8:case g.Uint8z:case g.Byte:return 1;case g.Sint16:case g.Uint16:case g.Uint16z:return 2;case g.
Sint32:case g.Uint32:case g.Uint32z:case g.Float32:return 4;case g.Float64:case g.Sint64:case g.Uint64:case g.Uint64z:return 8;default:return}}isSupportedBaseType(e){return e===g.String||this.getBaseTypeSize(
e)!==void 0}writeUInt8(e){this.data.push(e)}writeUInt16(e){this.data.push(e&255,e>>>8&255)}writeInt8(e){this.writeUInt8(e<0?256+e:e)}writeInt16(e){this.writeUInt16(e<0?65536+e:e)}writeUInt32(e){this.data.
push(e&255,Math.floor(e/256)&255,Math.floor(e/65536)&255,Math.floor(e/16777216)&255)}writeInt32(e){this.writeUInt32(e<0?4294967296+e:e)}writeUInt64(e){for(let t=mt;t<Qt;t++)this.writeUInt8(Number(e>>t*
Qt&tr))}writeInt64(e){this.writeUInt64(e<mt?rr+e:e)}writeFloat32(e){let t=new Uint8Array(4);new DataView(t.buffer).setFloat32(0,e,!0),t.forEach(r=>this.writeUInt8(r))}writeFloat64(e){let t=new Uint8Array(
8);new DataView(t.buffer).setFloat64(0,e,!0),t.forEach(r=>this.writeUInt8(r))}static assertIntegerInRange(e,t,r,i){if(typeof e!="number"||!Number.isInteger(e)||e<t||e>r)throw new RangeError(`${i} must\
 be an integer between ${t} and ${r}`);return e}};var en=1e3,tn=3600,nn=1609.344,pr=100,dr=14.5037738,hr={speedUnits:{"m/s":{multiplier:1,offset:0},mph:{multiplier:tn/nn,offset:0},"km/h":{multiplier:tn/en,offset:0}},lengthUnits:{m:{multiplier:1,offset:0},
mi:{multiplier:1/nn,offset:0},km:{multiplier:1/en,offset:0}},temperatureUnits:{celsius:{multiplier:1,offset:0},"\xB0C":{multiplier:1,offset:0},kelvin:{multiplier:1,offset:273.15},fahrenheit:{multiplier:9/
5,offset:32}},pressureUnits:{cbar:{multiplier:pr,offset:0},bar:{multiplier:1,offset:0},psi:{multiplier:dr,offset:0}}},$={scConst:180/Math.pow(2,31),options:hr,messages:Nt,types:Mt};function mr(n,e){let t=$.messages[e];return t?t[n]||{}:{}}function gr(n){let e=$.messages[n];return e?e.name:""}function gt(n){return{name:gr(n),getAttributes:e=>mr(e,n)}}var wr=new Map([[0,1],[1,1],[2,1],[3,2],[4,2],[5,4],[6,4],[7,1],[8,4],[9,8],[10,1],[11,2],[12,4],[13,1],[14,8],[15,8],[16,8]]);function wt(n){if(!Number.isInteger(n)||n<0||n>255||n&96)return null;let e=n&31;return wr.has(e)?e:null}var yr=96,rn=128,sn=31,yt=65535,Fr=yt+1,Ve=6310656e5,P=Symbol("invalid FIT field data"),on=new Map,an=new Set(["enum","uint8","byte"]);function pn(n){return n.includeRawMessages===!0||Array.isArray(n.
includeRawMessages)}function _r(n,e){return n.includeRawMessages===!0||Array.isArray(n.includeRawMessages)&&n.includeRawMessages.includes(e)}function Xe(n){var e;return(e=$.types.fit_base_type[n])!==null&&
e!==void 0?e:wt(n)===null?void 0:$.types.fit_base_type[n|128]}function Se(n){switch(n){case"enum":case"sint8":case"uint8":case"uint8z":case"byte":return 1;case"sint16":case"uint16":case"uint16z":return 2;case"\
sint32":case"uint32":case"uint32z":case"float32":return 4;case"float64":return 8;default:return}}function dn(n,e){let t=Se(n);return t!==void 0&&e%t!==0}function Ir(n,e){return n===void 0||n===e?!0:an.
has(String(n))&&an.has(String(e))}function xr(n,e){let t=0;n||e.reverse();for(let r=0;r<e.length;r++)t+=e[r]<<(r<<3)>>>0;return t}function Qe(n,e,t,r){var i,s;let o=(s=(i=t.rawType)!==null&&i!==void 0?
i:Xe(t.baseTypeNo))!==null&&s!==void 0?s:t.type;if(o==="string"){let f=[];for(let p=0;p<t.size;p++){let F=n[r+p];if(F)f.push(F);else if(t.isDeveloperField!==!0)break}return fn.Buffer.from(f).toString(
"utf-8")}let a=Se(o);if(a===void 0||t.size<a||t.size%a!==0||r<0||r+t.size>n.length||r+t.size>e.byteLength)return P;if(!(t.array===!0||String(t.type).endsWith("_array")||t.type==="exercise_category_arr\
ay"||t.isDeveloperField===!0&&t.size>a))return Ft(e,r,o,t.littleEndian);let l=[];for(let f=0;f<t.size;f+=a)l.push(Ft(e,r+f,o,t.littleEndian));return l}function Ft(n,e,t,r){switch(t){case"sint8":return n.
getInt8(e);case"sint16":return n.getInt16(e,r);case"uint16":case"uint16z":return n.getUint16(e,r);case"sint32":return n.getInt32(e,r);case"uint32":case"uint32z":return n.getUint32(e,r);case"float32":return n.
getFloat32(e,r);case"float64":return n.getFloat64(e,r);default:return n.getUint8(e)}}function hn(n){return new Date(n*1e3+Ve)}function mn(n){return n*$.scConst}function Pe(n,e,t){return e?n/e+(t??0):n}
function et(n,e,t,r,i){switch(e){case"date_time":case"local_date_time":return hn(n);case"sint32":return i==="semicircles"?mn(n):Pe(n,t,r);case"sint8":case"uint8":case"uint8z":case"sint16":case"uint16":case"\
uint16z":case"uint32":case"uint32z":case"float32":case"float64":return Pe(n,t,r);case"uint32_array":case"uint16_array":case"uint8_array":if(Array.isArray(n)){let s=e.replace("_array","");return n.map(
o=>pe(o,s)?null:Pe(o,t,r))}return Pe(n,t,r);case"exercise_category_array":return Array.isArray(n)?n.map(s=>pe(s,"uint16")?null:et(s,"exercise_category",t,r)):et(n,"exercise_category",t,r);default:{let s=$.
types[e];if(!s)return n;let o=on.get(e);if(!o){let u=[],l=!1;for(let f in s)if(f in s){let p=s[f];u.push([f,p]),String(p)==="mask"&&(l=!0)}o={entries:u,hasMask:l,typeMap:s},on.set(e,o)}if(!o.hasMask){
let u=o.typeMap[String(n)];return u===void 0?n:u}let a={};for(let[u,l]of o.entries)l==="mask"?a.value=n&Number(u):a[l]=(n&Number(u))!==0;return a}}}function tt(n){switch(n){case"enum":return 255;case"\
sint8":return 127;case"uint8":return 255;case"sint16":return 32767;case"uint16":return 65535;case"sint32":return 2147483647;case"uint32":return 4294967295;case"string":return 0;case"float32":return Number.
NaN;case"float64":return Number.NaN;case"uint8z":return 0;case"uint16z":return 0;case"uint32z":return 0;case"byte":return 255;case"sint64":return 9223372036854776e3;case"uint64":return 18446744073709552e3;case"\
uint64z":return 0;default:return}}function pe(n,e){let t=tt(e);return t!==void 0&&(Number.isNaN(t)?Number.isNaN(n):n===t)}function un(n,e){if(Array.isArray(n))return!1;let t=Xe(e);return typeof t=="st\
ring"?pe(n,t):!1}function je(n,e,t,r){var i,s,o,a;let u=e.name,l=(i=e.scale)!==null&&i!==void 0?i:null,f=(s=e.offset)!==null&&s!==void 0?s:0;if(Array.isArray(n)&&!String(e.type).endsWith("_array")&&e.
type!=="exercise_category_array"){let p=(a=(o=e.rawType)!==null&&o!==void 0?o:Xe(e.baseTypeNo))!==null&&a!==void 0?a:e.type;return n.map(F=>pe(F,p)?null:cn(et(F,e.type,l,f,e.units),u,t,r))}return cn(et(
n,e.type,l,f,e.units),u,t,r)}function Me(n){return n!=="unknown"&&n!==""&&n!==void 0}function Ke(n,e){let t=$.options[n];return e&&Object.prototype.hasOwnProperty.call(t,e)?t[e]:void 0}function gn(n,e){
switch(n){case"speed":case"enhanced_speed":case"vertical_speed":case"avg_speed":case"avg_grade_adjusted_speed":case"max_speed":case"speed1s":case"ball_speed":case"enhanced_avg_speed":case"enhanced_max\
_speed":case"avg_pos_vertical_speed":case"max_pos_vertical_speed":case"avg_neg_vertical_speed":case"max_neg_vertical_speed":return Ke("speedUnits",e.speedUnit);case"distance":case"total_distance":case"\
enhanced_avg_altitude":case"enhanced_min_altitude":case"enhanced_max_altitude":case"enhanced_altitude":case"height":case"odometer":case"avg_stroke_distance":case"min_altitude":case"avg_altitude":case"\
max_altitude":case"total_ascent":case"total_descent":case"altitude":case"cycle_length":case"auto_wheelsize":case"custom_wheelsize":case"gps_accuracy":return Ke("lengthUnits",e.lengthUnit);case"tempera\
ture":case"min_temperature":case"temperature_min":case"avg_temperature":case"max_temperature":case"temperature_max":return Ke("temperatureUnits",e.temperatureUnit);case"pressure":case"start_pressure":case"\
end_pressure":return Ke("pressureUnits",e.pressureUnit)}}function cn(n,e,t,r){switch(e){case"device_type":{let i=r.source_type==="local"||r.source_type===5,s=r.source_type==="bluetooth_low_energy"||r.
source_type===3||r.source_type==="bluetooth"||r.source_type===2,o=r.source_type==="antplus"||r.source_type===1||r.source_type==="ant"||r.source_type===0;return i?$.types.local_device_type[n]||n:s?$.types.
ble_device_type[n]||n:o&&$.types.antplus_device_type[n]||n}case"ant_id":{let i=n>>>28&15,s=n>>>24&15,o=n>>>16&255,a=n&65535;return`${i.toString(16).toUpperCase()}-${s.toString(16).toUpperCase()}-${o.toString(
16).toUpperCase().padStart(2,"0")}-${a.toString(16).toUpperCase().padStart(4,"0")}`}default:{let i=gn(e,t);return i?n*i.multiplier+i.offset:n}}}function wn(n,e,{definition:t,byteOffset:r},i,s){var o;let{
name:a,rawType:u,type:l,size:f,littleEndian:p}=t;if(t.array||t.fDefNo===253||l==="date_time"||l==="local_date_time"||a.includes("timestamp")||a==="device_type"||a==="ant_id")throw new TypeError("Field\
 has no supported scalar edit");if(u==="string"){if(typeof i!="string"||i.includes("\0"))throw new TypeError("Expected a string without NUL characters");let U=$e.string(i);if(U.length>f)throw new RangeError(
`String including its terminator must fit in ${f} bytes`);if(n.fill(0,r,r+f),n.set(U,r),Qe(n,e,t,r)!==i)throw new RangeError("String must be valid UTF-8");return i}let F=Se(u);if(typeof u!="string"||F!==
f)throw new TypeError("Field has no supported scalar wire type");let b=gn(a,s),M=l==="sint32"&&t.units==="semicircles",V=Se(l)&&l!=="enum"&&l!=="byte"?t.scale:void 0,T=$.types[l],d;if(typeof i=="strin\
g"&&T){let U=Object.keys(T).filter(y=>T[Number(y)]===i);if(U.length!==1)throw new RangeError("Expected an unambiguous FIT enum label");d=Number(U[0])}else if(typeof i=="number"&&Number.isFinite(i)){let U=b?
(i-b.offset)/b.multiplier:i;d=M?U/$.scConst:V?(U-((o=t.offset)!==null&&o!==void 0?o:0))*V:U}else throw new TypeError("Expected a finite number or a FIT enum label");if(u==="float32")e.setFloat32(r,d,p);else if(u===
"float64")e.setFloat64(r,d,p);else{let U=u.startsWith("sint"),y=Math.pow(2,F*8-(U?1:0)),G=U?-y:0,q=y-1;if(M||V&&(V!==1||t.offset)||b&&(b.multiplier!==1||b.offset!==0)){let D=tt(u),I=D===G?G+1:G,k=D===
q?q-1:q,O=d<I?I:d>k?k:void 0;if(O!==void 0){if(i!==je(O,t,s,{}))throw new RangeError("Value is outside the FIT integer range");d=O}d=Math.round(d)}if(!Number.isInteger(d)||d<G||d>q)throw new RangeError(
"Value is outside the FIT integer range or precision");F===1?e.setUint8(r,d):F===2?e.setUint16(r,d,p):e.setUint32(r,d,p)}let R=Qe(n,e,t,r);if(!Number.isFinite(R)||pe(R,l)||pe(R,u))throw new RangeError(
"Value overflows the FIT field or encodes its missing-value sentinel");let j=je(R,t,s,{});if(typeof j!=typeof i||T&&j!==i||typeof j=="number"&&!Number.isFinite(j))throw new RangeError("Value cannot be\
 represented as the requested FIT field");return j}function br(n,e,t,r){var i,s,o,a,u,l,f;let p=(i=t[n.developerDataIndex])===null||i===void 0?void 0:i[n.fieldDefinitionNumber];if(!p){n.resolvedFieldDef=
void 0,n.resolvedFrom=void 0;return}if(n.resolvedFrom===p&&n.resolvedFieldDef)return n.resolvedFieldDef;let F=p.fit_base_type_id,b=typeof F=="number"?F:Number((s=Object.entries($.types.fit_base_type).
find(([,T])=>T===F))===null||s===void 0?void 0:s[0]),M=Xe(b);if(!Number.isInteger(b)||M===void 0){if(n.resolvedFieldDef=void 0,n.resolvedFrom=void 0,r.force||pn(r))return;throw new Error(`Unsupported \
base type for developer data index ${n.developerDataIndex}, field ${n.fieldDefinitionNumber}`)}let V={type:M,rawType:M,fDefNo:n.fieldDefinitionNumber,size:n.size,array:M!=="string"&&n.size>((o=Se(M))!==
null&&o!==void 0?o:n.size),endianAbility:(b&128)===128,littleEndian:e,baseTypeNo:b,name:(a=p.field_name)!==null&&a!==void 0?a:"",dataType:b&15,scale:(u=p.scale)!==null&&u!==void 0?u:1,offset:-((l=p.offset)!==
null&&l!==void 0?l:0),units:(f=p.units)!==null&&f!==void 0?f:"",requiresBoundedDataView:dn(M,n.size),developerDataIndex:n.developerDataIndex,isDeveloperField:!0};return n.resolvedFieldDef=V,n.resolvedFrom=
p,V}function re(n,e,t){return Object.assign(new Error(n),Object.assign({byteOffset:e},t===void 0?{}:{recordHeader:t}))}function ln(n,e){return n+(e-(n&yt)&yt)}function Tr(n,e){let t=-1/0;for(let r of n){
let i=typeof r=="number"?r:r.seconds;if(i<t||i>e||typeof r!="number"&&e-r.reference>=Fr)return;t=i}for(let r of n)typeof r!="number"&&(r.sample.timestamp=new Date(r.seconds*1e3+Ve))}function yn(n){return!!n.
force&&!n.strict&&!n.elapsedRecordField&&!n.includeRawMessages&&!n.rawMessagesOnly&&!n.includeRawDeveloperFields&&!n.includeUnmappedMessages&&n.speedUnit==="m/s"&&n.lengthUnit==="m"&&n.temperatureUnit===
"celsius"&&n.pressureUnit==="bar"}function Er(n,e){var t;if(n.globalMessageNumber!==20||!n.completeDefinition||n.reservedHeaderBit||!((t=n.developerFieldDefs)===null||t===void 0)&&t.length||!yn(e))return;
let r=[],i=0;for(let s of n.fieldDefs){let{rawType:o,type:a,fDefNo:u,name:l}=s;if(o===void 0||s.array||s.size!==Se(o))return;let f=i;if(i+=s.size,u===253&&(a!=="date_time"||o!=="uint32"))return;if(!Me(
l))continue;let p=tt(o),F=tt(a);if(p===void 0||F!==void 0&&!Object.is(F,p)||l==="device_type"||l==="ant_id")return;let b="profile";u===253?b="timestamp":a===o&&a!=="enum"&&a!=="byte"&&(b=a==="sint32"&&
s.units==="semicircles"?"coordinate":"number"),r.push({definition:s,offset:f,rawType:o,invalid:p,format:b})}return{size:i,fields:r}}function Ur(n,e,t,r,i,s){let o={};for(let a of r.fields){let u=Ft(n,
e+a.offset,a.rawType,t),l=u!==a.invalid&&!Number.isNaN(u);if(a.format==="timestamp"&&(s.lastTimestamp=l?u:void 0),!l)continue;let{definition:f}=a;switch(a.format){case"timestamp":o[f.name]=hn(u);break;case"\
coordinate":o[f.name]=mn(u);break;case"number":o[f.name]=Pe(u,f.scale,f.offset);break;case"profile":o[f.name]=je(u,f,i,o);break}}return o}function Fn(n,e,t,r,i,s,o,a=new DataView(n.buffer,n.byteOffset,
n.byteLength),u={},l=a.byteLength,f=!1){var p,F,b,M,V;if(r<0||r>=l)throw re("Invalid FIT record bounds",r);let T=n[r],d=T&15,R=(T&rn)===rn,j=!R&&(T&16)!==0,U=i.strict||pn(i);if(R)d=(T&yr)>>5;else if((T&
64)===64){let m=U||j;if(m&&r+6>l)throw re("Invalid FIT definition bounds",r,T);let h=(T&32)===32,_=n[r+2]===0,x=n[r+5],E=r+6+x*3;if(m&&(U&&j||n[r+1]!==0||n[r+2]>1||E>l||h&&E+1>l))throw re("Invalid FIT\
 definition",r,T);let v=h?n[r+5+x*3+1]:0,C=E+(h?1+v*3:0);if(m&&C>l)throw re("Invalid FIT developer definition bounds",r,T);let B={littleEndian:_,globalMessageNumber:xr(_,[n[r+3],n[r+4]]),numberOfFields:x+
v,fieldDefs:[],developerFieldDefs:[],rawData:[],completeDefinition:r+6<=l&&n[r+1]===0&&n[r+2]<=1&&C<=l,reservedHeaderBit:j},W=gt(B.globalMessageNumber);for(let ie=0;ie<x;ie++){let Q=r+6+ie*3,_e=n[Q+2],
X=n[Q],Ie=n[Q+1],se=Xe(_e),{field:ze,type:xe,baseType:Oe,array:ke,scale:N,offset:ee,units:w}=W.getAttributes(n[Q]),Z=B.globalMessageNumber===20&&X===13&&Ie===1&&Oe==="sint8"&&se==="uint8"||Ir(Oe,se),be={
type:Z?xe:se??"",rawType:se,fDefNo:X,size:Ie,array:Z?ke===!0||String(xe).endsWith("_array"):!1,endianAbility:(_e&128)===128,littleEndian:_,baseTypeNo:_e,name:Z?ze:"",dataType:_e&15,scale:Z?N:null,offset:Z?
ee:0,units:Z?w:"",requiresBoundedDataView:dn(se,Ie)};B.fieldDefs.push(be)}for(let ie=0;ie<v;ie++){let Q=r+6+x*3+1+ie*3;(p=B.developerFieldDefs)===null||p===void 0||p.push({fieldDefinitionNumber:n[Q],size:n[Q+
1],developerDataIndex:n[Q+2]})}B.rawData=Array.from({length:B.numberOfFields},()=>P),B.recordLayout=Er(B,i),e[d]=B;let ye=r+6+B.numberOfFields*3,Fe=ye+1;return{messageType:"definition",nextIndex:h?Fe:
ye}}if(!R&&((T&32)!==0||U&&j))throw re("Invalid FIT data record header",r,T);let y=e[d];if(!y)throw Object.assign(re("FIT data record has no local definition",r,T),{localMessageType:d});let G=j||y.reservedHeaderBit;
if(G&&!y.completeDefinition)throw re("Invalid FIT definition for reserved header compatibility",r,T);let q=y.recordLayout;if(!f&&q&&!R&&!G&&yn(i)){let m=r+1+q.size;if(m<=l&&m<=a.byteLength&&m<=n.length)
return{globalMessageNumber:y.globalMessageNumber,littleEndian:y.littleEndian,messageType:"record",nextIndex:m,message:Ur(a,r+1,y.littleEndian,q,i,u)}}let de=0,D=r+1,I={},k=gt(y.globalMessageNumber),O=(F=
y.developerFieldDefs)!==null&&F!==void 0?F:[],A=f&&k.name&&k.name!=="developer_data_id"&&k.name!=="field_description"?new Map:void 0,qe=y.fieldDefs.length+O.length,Re=_r(i,y.globalMessageNumber),De=i.
includeRawDeveloperFields===!0||Array.isArray(i.includeRawDeveloperFields)&&i.includeRawDeveloperFields.includes(y.globalMessageNumber),ae=Re?[]:void 0,ue=De||Re?[]:void 0,J=i.includeUnmappedMessages?
[]:void 0,K=i.includeUnmappedMessages?[]:void 0;if(U||G){let m=y.fieldDefs.reduce((_,x,E)=>_+(R&&E===0&&x.fDefNo===253?0:x.size),0),h=O.reduce((_,x)=>_+x.size,0);if(r+1+m+h>l)throw re("Invalid FIT dat\
a record bounds",r,T)}let L=(b=y.rawData)!==null&&b!==void 0?b:y.rawData=Array.from({length:qe},()=>P),ce=0;for(let m=0;m<y.fieldDefs.length;m++){let h=y.fieldDefs[m];if(R&&m===0&&h.fDefNo===253){L[m]=
P;continue}let _=y.globalMessageNumber===20&&h.fDefNo===13&&h.size===1&&h.type==="sint8"&&h.rawType==="uint8",x=!Me(h.name)||_;if((ae||J&&x)&&D+h.size<=l){let v={fieldDefinitionNumber:h.fDefNo,baseType:h.
baseTypeNo,rawValue:Array.from(n.subarray(D,D+h.size))};ae?.push(v),x&&J?.push(v)}let E=_&&n[D]>=127?P:Qe(n,a,h,D);if(E!==P&&!pe(E,h.type)&&!un(E,h.baseTypeNo)){if(L[m]=E,ce++,A&&Me(h.name)){let v=A.has(
h.name)?void 0:{definition:h,byteOffset:D};A.set(h.name,v)}!R&&h.fDefNo===253&&(u.lastTimestamp=typeof E=="number"?E:void 0)}else L[m]=P,!R&&h.fDefNo===253&&(u.lastTimestamp=void 0);D+=h.size,de+=h.size}
for(let m=0;m<O.length;m++){let h=O[m],_=y.fieldDefs.length+m,x=br(h,y.littleEndian,t,i),E=!x||!Me(x.name);if((ue||K&&E)&&D+h.size<=l){let v={developerDataIndex:h.developerDataIndex,fieldDefinitionNumber:h.
fieldDefinitionNumber,rawValue:Array.from(n.subarray(D,D+h.size))};ue?.push(v),E&&K?.push(v)}if(x){let v=Qe(n,a,x,D);v!==P&&!pe(v,x.type)&&!un(v,x.baseTypeNo)?(L[_]=v,ce++):L[_]=P}else L[_]=P;D+=h.size,
de+=h.size}for(let m=0;m<y.fieldDefs.length;m++){let h=L[m];if(h===P)continue;let _=y.fieldDefs[m];Me(_.name)&&(I[_.name]=h)}for(let m=0;m<O.length;m++){let h=L[y.fieldDefs.length+m],_=O[m].resolvedFieldDef;
if(h===P||!_)continue;let x=_.name;x!=="unknown"&&x!==""&&(I[x]=h)}for(let m=0;m<y.fieldDefs.length;m++){let h=L[m];if(h===P)continue;let _=y.fieldDefs[m];Me(_.name)&&(I[_.name]=je(h,_,i,I))}for(let m=0;m<
O.length;m++){let h=L[y.fieldDefs.length+m],_=O[m].resolvedFieldDef;if(h===P||!_)continue;let x=_.name;x!=="unknown"&&x!==""&&(I[x]=je(h,_,i,I),A?.delete(x))}let he;if(R){let m=u.lastTimestamp;if(m===
void 0){if(!i.force||i.strict)throw re("Compressed timestamp requires a previous timestamp",r,T)}else{let h=T&sn,_=m&sn,x=h<_?32:0,E=m-_+h+x;if(E>=4294967295)throw re("Compressed timestamp exceeds FIT\
 uint32 range",r,T);u.lastTimestamp=E,he=E,I.timestamp=new Date(E*1e3+Ve),ce++}}ce>0&&k.name==="record"&&i.elapsedRecordField&&(A?.delete("elapsed_time"),A?.delete("timer_time"),I.elapsed_time=(I.timestamp-
(s||0))/1e3,I.timer_time=I.elapsed_time-o),k.name==="field_description"&&Number.isInteger(I.developer_data_index)&&I.developer_data_index>=0&&I.developer_data_index<=255&&Number.isInteger(I.field_definition_number)&&
I.field_definition_number>=0&&I.field_definition_number<=255&&(t[I.developer_data_index]=t[I.developer_data_index]||[],t[I.developer_data_index][I.field_definition_number]=I);let we=k.name==="monitori\
ng",Ce=u.monitoringTimestamp===void 0&&!i.rawMessagesOnly;if(we||Ce&&k.name==="monitoring_info"){let m=y.fieldDefs.findIndex(E=>E.fDefNo===253),h=L[m],_=y.fieldDefs[m],x=_?.rawType==="uint32"&&_.size===
4;if(typeof h=="number")we?(x&&u.earlyMonitoringTimes&&Tr(u.earlyMonitoringTimes,h),u.earlyMonitoringTimes=void 0,u.monitoringInfoTimestamp=void 0,u.monitoringTimestamp=h,I.timestamp=new Date(h*1e3+Ve)):
x&&(u.monitoringInfoTimestamp=h);else if(we){if(typeof I.timestamp16=="number"&&u.monitoringTimestamp!==void 0&&!I.timestamp)u.monitoringTimestamp=ln(u.monitoringTimestamp,I.timestamp16),I.timestamp=new Date(
u.monitoringTimestamp*1e3+Ve);else if(Ce){if(he!==void 0)((M=u.earlyMonitoringTimes)!==null&&M!==void 0?M:u.earlyMonitoringTimes=[]).push(he);else if(u.monitoringInfoTimestamp!==void 0&&!I.timestamp){
let E=y.fieldDefs.findIndex(C=>C.fDefNo===26&&C.rawType==="uint16"&&C.size===2),v=L[E];if(typeof v=="number"&&v===I.timestamp16){let C=u.monitoringInfoTimestamp;((V=u.earlyMonitoringTimes)!==null&&V!==
void 0?V:u.earlyMonitoringTimes=[]).push({reference:C,seconds:ln(C,v),sample:I})}}}}}return{globalMessageNumber:y.globalMessageNumber,littleEndian:y.littleEndian,compressedTimestamp:he,messageType:k.name,
nextIndex:r+de+1,message:I,rawFields:ae,rawDeveloperFields:ue,editableFields:A?.size?A:void 0,unmappedFields:J&&J.length>0?J:void 0,unmappedDeveloperFields:K&&K.length>0?K:void 0}}function He(n,e,t){let r=[0,52225,55297,5120,61441,15360,10240,58369,40961,27648,30720,46081,20480,39937,34817,17408],i=0;for(let s=e;s<t;s++){let o=n[s],a=r[i&15];i=i>>4&4095,i=i^a^r[o&15],a=r[i&15],
i=i>>4&4095,i=i^a^r[o>>4&15]}return i}var vr=new Set(["raw_messages","raw_developer_fields","unmapped_messages"]);function _t(n){return typeof n=="object"&&n!==null}function It(n,e,t){return Array.isArray(n)?`${e}[${t}]`:`${e}.${t}`}function _n(n,e){
return(Array.isArray(n)?n.length===e.length:e.length===void 0)&&Object.keys(n).length===e.entries.length&&e.entries.every(([t])=>Object.prototype.hasOwnProperty.call(n,t))}var nt=class{constructor(e,t,r){
this.fit=e,this.source=t,this.fields=r,this.snapshots=new Map,this.capture(e,"$")}save(e,t){let r=this.collectEdits(),i=this.source.slice();if(r.size===0)return i;let s=new DataView(i.buffer),o=new Map;
for(let[u,{path:l,value:f}]of r)try{o.set(u,wn(i,s,u,f,e))}catch(p){let F=p instanceof Error?p.message:String(p);throw Object.assign(new Error(`Cannot save FIT edit at ${l}: ${F}`),{cause:p})}let a=i.
length-2;return s.setUint16(a,He(i,0,a),!0),this.verify(this.fit,t(i.buffer),o,new Map),i}capture(e,t){if(this.snapshots.has(e))return;let r={path:t,entries:Object.entries(e)};e instanceof Date&&(r.time=
e.getTime()),Array.isArray(e)&&(r.length=e.length),this.snapshots.set(e,r);for(let[i,s]of r.entries)_t(s)&&this.capture(s,It(e,t,i))}collectEdits(){var e;let t=new Map;for(let[r,i]of this.snapshots){if(!_n(
r,i))throw new Error(`Cannot save FIT edit at ${i.path}: properties or records were added or removed`);if(r instanceof Date&&!Object.is(r.getTime(),i.time))throw new Error(`Cannot save FIT edit at ${i.
path}: timestamp edits are unsupported`);let s=r;for(let[o,a]of i.entries){let u=s[o];if(Object.is(u,a))continue;let l=It(r,i.path,o),f=(e=this.fields.get(r))===null||e===void 0?void 0:e.get(o);if(!f||
typeof a!="number"&&typeof a!="string"||typeof u!="number"&&typeof u!="string")throw new Error(`Cannot save FIT edit at ${l}: expected an in-place edit to an existing native scalar field`);let p=t.get(
f);if(p&&!Object.is(p.value,u))throw new Error(`Cannot save FIT edit at ${l}: conflicts with ${p.path}`);t.set(f,{path:l,value:u})}}return t}verify(e,t,r,i){var s,o;let a=this.snapshots.get(e),u=i.get(
e);if(u&&u===t)return;if(u||!_t(t)||!_n(t,a)||e instanceof Date&&!(t instanceof Date&&Object.is(a.time,t.getTime())))throw new Error(`FIT edits changed the decoded structure at ${a.path}`);i.set(e,t);
let l=t;for(let[f,p]of a.entries){if(e===this.fit&&vr.has(f))continue;let F=(s=this.fields.get(e))===null||s===void 0?void 0:s.get(f);if(_t(p))this.verify(p,l[f],r,i);else if(!Object.is((o=F&&r.get(F))!==
null&&o!==void 0?o:p,l[f]))throw new Error(`FIT edits changed the decoded value unexpectedly at ${It(e,a.path,f)}`)}}};function rt(n){if(n==null)return;let e=n instanceof Date?n.getTime():new Date(n).getTime();return Number.isFinite(e)?e:void 0}function xt(n,e,t){var r;let i=[...n],s=0;for(let o=0;o<i.length;o++){let a=i[o+
1],u=[],l=rt(a?.start_time);for(let f=s;f<t.length;f++){let p=t[f];if(a&&l!==void 0){let F=rt((r=p.timestamp)!==null&&r!==void 0?r:p.start_time);if(F===void 0||l>F)u.push(p),s=f+1;else if(l<=F){s=f;break}}else
u.push(p),s=f+1}i[o][e]||(i[o][e]=u)}return i}function In(n,e){let t=[...n],r=0;for(let i=0;i<t.length;i++){let s=t[i+1],o=[],a=rt(s?.start_time);for(let u=r;u<e.length;u++){let l=e[u];if(s&&a!==void 0){
let f=rt(l.start_time);if(f===void 0||a>f)o.push(l),r=u+1;else if(a<=f){r=u;break}}else o.push(l),r=u+1}t[i].laps||(t[i].laps=o)}return t}function Ar(n){return n.trim().toLowerCase().replace(/[\s_-]/g,"")}function bt(n){return new Map(Object.entries(n).filter(e=>typeof e[1]=="string").map(([e,t])=>[Ar(t),Number(e)]))}var Kr=bt(At),Qr=bt(
Bt),ei=bt(vt);var Br=function(n,e,t,r){function i(s){return s instanceof t?s:new t(function(o){o(s)})}return new(t||(t=Promise))(function(s,o){function a(f){try{l(r.next(f))}catch(p){o(p)}}function u(f){try{l(r.throw(
f))}catch(p){o(p)}}function l(f){f.done?s(f.value):i(f.value).then(a,u)}l((r=r.apply(n,e||[])).next())})};function Tt(n,e){let t=n[e];return n.length-e>=t&&(t===12||t===14)&&n[e+8]===46&&n[e+9]===70&&
n[e+10]===73&&n[e+11]===84}var Ge=class{constructor(e={}){var t,r,i,s,o,a;if(e.editable&&e.rawMessagesOnly)throw new TypeError("Editable FIT parsing requires decoded messages");this.editStates=e.editable?
new WeakMap:void 0,this.options={force:e.editable?!1:(t=e.force)!==null&&t!==void 0?t:!0,strict:e.editable||((r=e.strict)!==null&&r!==void 0?r:!1),speedUnit:e.speedUnit||"m/s",lengthUnit:e.lengthUnit||
"m",temperatureUnit:e.temperatureUnit||"celsius",elapsedRecordField:e.elapsedRecordField||!1,pressureUnit:e.pressureUnit||"bar",mode:e.mode||"list",includeRawDeveloperFields:(i=e.includeRawDeveloperFields)!==
null&&i!==void 0?i:!1,includeRawMessages:(s=e.includeRawMessages)!==null&&s!==void 0?s:!1,includeUnmappedMessages:(o=e.includeUnmappedMessages)!==null&&o!==void 0?o:!1,rawMessagesOnly:(a=e.rawMessagesOnly)!==
null&&a!==void 0?a:!1}}parseAsync(e){return new Promise((t,r)=>{this.parse(e,(i,s)=>{i?r(i):s&&t(s)})})}parseFilesAsync(e){return Br(this,void 0,void 0,function*(){let t=e instanceof ArrayBuffer?new Uint8Array(
e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength),r=[],i=0;do{let s=t.length-i,o=t[i];if(r.length>0&&!this.options.strict&&!Tt(t,i))break;if(s<12)throw new Error("File to small to be a FIT file");
if(o!==12&&o!==14)throw new Error("Incorrect header size");if(s<o)throw new Error("File to small to be a FIT file");if(t[i+8]!==46||t[i+9]!==70||t[i+10]!==73||t[i+11]!==84)throw new Error("Missing '.F\
IT' in header");let a=new DataView(t.buffer,t.byteOffset+i,s).getUint32(4,!0),u=i+o+a,l=Math.min(u+2,t.length);this.options.force&&!this.options.strict&&(Tt(t,u)?l=u:Tt(t,u+1)&&(l=u+1));try{r.push(yield new Promise(
(f,p)=>{this.parseFile(t.slice(i,l).buffer,(F,b)=>{F?p(F):b&&f(b)})}))}catch(f){throw f instanceof Error&&"byteOffset"in f&&typeof f.byteOffset=="number"&&(f.byteOffset+=i),f instanceof Error?f:new Error(
String(f))}i=l}while(i<t.length);return r})}parse(e,t){this.parseFile(e,t)}save(e){var t;let r=(t=this.editStates)===null||t===void 0?void 0:t.get(e);if(!r)throw new TypeError("Expected an editable FI\
T result from this parser");return r.save(this.options,i=>{let s;return this.parseFile(i,(o,a)=>{if(o)throw new Error(o);s=a},!1),s})}parseFile(e,t,r=this.editStates!==void 0){var i,s,o,a;let u=e instanceof
ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength),l=r?u.slice():u,f=new DataView(l.buffer,l.byteOffset,l.byteLength);if(l.length<12){t("File to small to be a FIT file",void 0);
return}let p=l[0];if(p!==14&&p!==12){t("Incorrect header size",void 0);return}if(l.length<p){t("File to small to be a FIT file",void 0);return}let F="";for(let N=8;N<12;N++)F+=String.fromCharCode(l[N]);
if(F!==".FIT"){t("Missing '.FIT' in header",void 0);return}if(p===14&&!this.options.force){let N=l[12]+(l[13]<<8),ee=He(l,0,12);if(N!==0&&N!==ee){t("Header CRC mismatch",void 0);return}}let b=l[1],M=l[2]+
(l[3]<<8),T=f.getUint32(4,!0)+p;if(T>l.length){t("File data exceeds input length",void 0);return}if((!this.options.force||this.options.strict)&&T+2>l.length){t("File CRC missing",void 0);return}if(this.
options.strict&&T+2<l.length){t("Unexpected bytes after FIT file",void 0);return}if(!this.options.force){let N=l[T]+(l[T+1]<<8),ee=He(l,0,T);if(N!==ee){t("File CRC mismatch",void 0);return}}let d={profileVersion:M,
protocolVersion:b},R={},j=[],U=[],y=[],G=[],q=[],de=[],D=[],I=[],k=[],O=[],A=[],qe=[],Re=[],De=[],ae=[],ue=[],J=[],K=[],L=[],ce=[],he=[],we=[],Ce=[],m=[],h=[],_=[],x=[],E=[],v=[],C=this.options.includeRawDeveloperFields===
!0||Array.isArray(this.options.includeRawDeveloperFields)?[]:void 0,B=this.options.includeRawMessages===!0||Array.isArray(this.options.includeRawMessages)?[]:void 0,W=this.options.includeUnmappedMessages?
[]:void 0,ye=B||C||W?new Map:void 0,Fe=p,ie=[],Q=[],_e={},X=r?new WeakMap:void 0,Ie=this.options.mode==="cascade",se=Ie||this.options.mode==="both",ze,xe,Oe=0;for(;Fe<T;){let{globalMessageNumber:N,littleEndian:ee,
message:w,messageType:le,nextIndex:Z,compressedTimestamp:be,rawFields:Et,rawDeveloperFields:Te,unmappedFields:Ee,unmappedDeveloperFields:Ue,editableFields:Ut}=Fn(l,ie,Q,Fe,this.options,ze,Oe,f,_e,T,r);
if(this.options.strict&&(!Number.isInteger(Z)||Z<=Fe||Z>T))throw new Error("Invalid FIT record bounds");if(Fe=Z,ye&&N!==void 0){let We=(i=ye.get(N))!==null&&i!==void 0?i:0;ye.set(N,We+1),Et&&ee!==void 0&&
B?.push(Object.assign(Object.assign({global_message_number:N,message_index:We,little_endian:ee},be===void 0?{}:{compressed_timestamp:be}),{fields:Et.map(S=>({field_definition_number:S.fieldDefinitionNumber,
base_type:S.baseType,raw_value:S.rawValue})),developer_fields:(Te??[]).map(S=>({developer_data_index:S.developerDataIndex,field_definition_number:S.fieldDefinitionNumber,raw_value:S.rawValue}))})),Te?.
forEach(S=>{C?.push({global_message_number:N,message_index:We,developer_data_index:S.developerDataIndex,field_definition_number:S.fieldDefinitionNumber,raw_value:S.rawValue})}),ee!==void 0&&(Ee?.length||
Ue?.length)&&W?.push(Object.assign(Object.assign({global_message_number:N,message_index:We,little_endian:ee},be===void 0?{}:{compressed_timestamp:be}),{fields:(Ee??[]).map(S=>({field_definition_number:S.
fieldDefinitionNumber,base_type:S.baseType,raw_value:S.rawValue})),developer_fields:(Ue??[]).map(S=>({developer_data_index:S.developerDataIndex,field_definition_number:S.fieldDefinitionNumber,raw_value:S.
rawValue}))}))}if(!this.options.rawMessagesOnly)switch(Ut&&X?.set(w,Ut),le!==""&&le!=="definition"&&w!==void 0&&((s=R[le])!==null&&s!==void 0?s:R[le]=[]).push(w),le){case"battery":j.push(w);break;case"\
lap":y.push(w);break;case"session":U.push(w);break;case"event":w.event==="timer"&&(w.event_type==="stop_all"?xe=w.timestamp:w.event_type==="start"&&xe&&(Oe+=(w.timestamp-xe)/1e3)),q.push(w);break;case"\
length":ce.push(w);break;case"hrv":I.push(w);break;case"hr_zone":de.push(w);break;case"power_zone":D.push(w);break;case"record":ze||(ze=w.timestamp,this.options.elapsedRecordField&&(w.elapsed_time=0,w.
timer_time=0)),G.push(w);break;case"field_description":A.push(w);break;case"device_info":k.push(w);break;case"developer_data_id":O.push(w);break;case"dive_gas":qe.push(w);break;case"course_point":Re.push(
w);break;case"sport":De.push(w);break;case"file_id":w&&K.push(w);break;case"definition":w&&J.push(w);break;case"monitoring":ae.push(w);break;case"monitoring_info":L.push(w);break;case"stress_level":ue.
push(w);break;case"software":d.software=w;break;case"tank_update":he.push(w);break;case"tank_summary":we.push(w);break;case"jump":Ce.push(w);break;case"set":m.push(w);break;case"split":h.push(w);break;case"\
split_summary":_.push(w);break;case"time_in_zone":x.push(w);break;case"activity_metrics":E.push(w);break;case"user_metrics":v.push(w);break;default:le!==""&&(d[le]=w);break}}if(this.options.rawMessagesOnly){
C&&(d.raw_developer_fields=C),B&&(d.raw_messages=B),W&&W.length>0&&(d.unmapped_messages=W),t(void 0,d);return}if(d.hr_zone=de,d.power_zone=D,d.dive_gases=qe,d.course_points=Re,d.sports=De,d.monitors=ae,
d.stress=ue,d.file_ids=K,d.monitor_info=L,d.definitions=J,d.tank_updates=he,d.tank_summaries=we,d.jumps=Ce,d.splits=h,d.split_summaries=_,d.time_in_zone=x,d.activity_metrics=E,d.user_metrics=v,d.batteries=
j,d.messages=R,C&&(d.raw_developer_fields=C),B&&(d.raw_messages=B),W&&W.length>0&&(d.unmapped_messages=W),se){y=xt(y,"records",G),y=xt(y,"lengths",ce),U=In(U,y);let N=d.activity&&X?.get(d.activity);d.
activity=Object.assign(Object.assign({},(o=d.activity)!==null&&o!==void 0?o:{}),{sessions:U,events:q,hrv:I,device_infos:k,developer_data_ids:O,field_descriptions:A,sports:De,sets:m,splits:h,split_summaries:_}),
N&&X?.set(d.activity,N)}Ie||(d.sessions=U,d.laps=y,d.lengths=ce,d.records=G,d.events=q,d.device_infos=k,d.developer_data_ids=O,d.field_descriptions=A,d.hrv=I,d.sets=m);let ke=d;X&&((a=this.editStates)===
null||a===void 0||a.set(ke,new nt(ke,l,X))),t(void 0,ke)}};self.onmessage=async function(n){try{let e=n.data;if(!(e instanceof ArrayBuffer)||e.byteLength<14||e.byteLength>8*1024*1024)throw new Error("This FIT activity is missing or too large.");let t=await new Ge(
{mode:"list",force:!1,strict:!0}).parseAsync(e);if(!(t.file_ids||[]).some(s=>s.type==="activity")||!Array.isArray(t.records)||!t.records.length)throw new Error("This FIT file does not contain a suppor\
ted recorded activity.");if(t.records.length>6e4)throw new Error("FIT activities are limited to 60,000 trackpoints.");let r=t.records.map(s=>[s.timestamp instanceof Date?s.timestamp.toISOString():null,
s.position_lat,s.position_long,s.enhanced_altitude??s.altitude,s.distance,s.heart_rate,s.cadence,s.enhanced_speed??s.speed,s.power]),i=(t.laps||[]).filter(s=>s.start_time instanceof Date).map(s=>s.start_time.
toISOString()).sort();self.postMessage({r,laps:i})}catch(e){self.postMessage({error:e?.message?.startsWith("This FIT")||e?.message?.startsWith("FIT activities")?e.message:"This FIT activity is incompl\
ete or could not be read."})}};
