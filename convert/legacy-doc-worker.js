/* Browser-only Word body extraction. Includes word-extractor v1.0.4 (MIT, https://github.com/morungos/node-word-extractor), buffer and its MIT dependencies.
The MIT License (MIT)

Copyright (c) 2016-2021 Stuart Watt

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
(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __esm = (fn, res, err) => function __init() {
    if (err) throw err[0];
    try {
      return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
    } catch (e) {
      throw err = [e], e;
    }
  };
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // node_modules/base64-js/index.js
  var require_base64_js = __commonJS({
    "node_modules/base64-js/index.js"(exports) {
      "use strict";
      init_inject();
      exports.byteLength = byteLength;
      exports.toByteArray = toByteArray;
      exports.fromByteArray = fromByteArray;
      var lookup = [];
      var revLookup = [];
      var Arr = typeof Uint8Array !== "undefined" ? Uint8Array : Array;
      var code = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      for (i = 0, len = code.length; i < len; ++i) {
        lookup[i] = code[i];
        revLookup[code.charCodeAt(i)] = i;
      }
      var i;
      var len;
      revLookup["-".charCodeAt(0)] = 62;
      revLookup["_".charCodeAt(0)] = 63;
      function getLens(b64) {
        var len2 = b64.length;
        if (len2 % 4 > 0) {
          throw new Error("Invalid string. Length must be a multiple of 4");
        }
        var validLen = b64.indexOf("=");
        if (validLen === -1) validLen = len2;
        var placeHoldersLen = validLen === len2 ? 0 : 4 - validLen % 4;
        return [validLen, placeHoldersLen];
      }
      function byteLength(b64) {
        var lens = getLens(b64);
        var validLen = lens[0];
        var placeHoldersLen = lens[1];
        return (validLen + placeHoldersLen) * 3 / 4 - placeHoldersLen;
      }
      function _byteLength(b64, validLen, placeHoldersLen) {
        return (validLen + placeHoldersLen) * 3 / 4 - placeHoldersLen;
      }
      function toByteArray(b64) {
        var tmp;
        var lens = getLens(b64);
        var validLen = lens[0];
        var placeHoldersLen = lens[1];
        var arr = new Arr(_byteLength(b64, validLen, placeHoldersLen));
        var curByte = 0;
        var len2 = placeHoldersLen > 0 ? validLen - 4 : validLen;
        var i2;
        for (i2 = 0; i2 < len2; i2 += 4) {
          tmp = revLookup[b64.charCodeAt(i2)] << 18 | revLookup[b64.charCodeAt(i2 + 1)] << 12 | revLookup[b64.charCodeAt(i2 + 2)] << 6 | revLookup[b64.charCodeAt(i2 + 3)];
          arr[curByte++] = tmp >> 16 & 255;
          arr[curByte++] = tmp >> 8 & 255;
          arr[curByte++] = tmp & 255;
        }
        if (placeHoldersLen === 2) {
          tmp = revLookup[b64.charCodeAt(i2)] << 2 | revLookup[b64.charCodeAt(i2 + 1)] >> 4;
          arr[curByte++] = tmp & 255;
        }
        if (placeHoldersLen === 1) {
          tmp = revLookup[b64.charCodeAt(i2)] << 10 | revLookup[b64.charCodeAt(i2 + 1)] << 4 | revLookup[b64.charCodeAt(i2 + 2)] >> 2;
          arr[curByte++] = tmp >> 8 & 255;
          arr[curByte++] = tmp & 255;
        }
        return arr;
      }
      function tripletToBase64(num) {
        return lookup[num >> 18 & 63] + lookup[num >> 12 & 63] + lookup[num >> 6 & 63] + lookup[num & 63];
      }
      function encodeChunk(uint8, start, end) {
        var tmp;
        var output = [];
        for (var i2 = start; i2 < end; i2 += 3) {
          tmp = (uint8[i2] << 16 & 16711680) + (uint8[i2 + 1] << 8 & 65280) + (uint8[i2 + 2] & 255);
          output.push(tripletToBase64(tmp));
        }
        return output.join("");
      }
      function fromByteArray(uint8) {
        var tmp;
        var len2 = uint8.length;
        var extraBytes = len2 % 3;
        var parts = [];
        var maxChunkLength = 16383;
        for (var i2 = 0, len22 = len2 - extraBytes; i2 < len22; i2 += maxChunkLength) {
          parts.push(encodeChunk(uint8, i2, i2 + maxChunkLength > len22 ? len22 : i2 + maxChunkLength));
        }
        if (extraBytes === 1) {
          tmp = uint8[len2 - 1];
          parts.push(
            lookup[tmp >> 2] + lookup[tmp << 4 & 63] + "=="
          );
        } else if (extraBytes === 2) {
          tmp = (uint8[len2 - 2] << 8) + uint8[len2 - 1];
          parts.push(
            lookup[tmp >> 10] + lookup[tmp >> 4 & 63] + lookup[tmp << 2 & 63] + "="
          );
        }
        return parts.join("");
      }
    }
  });

  // node_modules/ieee754/index.js
  var require_ieee754 = __commonJS({
    "node_modules/ieee754/index.js"(exports) {
      init_inject();
      exports.read = function(buffer, offset, isLE, mLen, nBytes) {
        var e, m;
        var eLen = nBytes * 8 - mLen - 1;
        var eMax = (1 << eLen) - 1;
        var eBias = eMax >> 1;
        var nBits = -7;
        var i = isLE ? nBytes - 1 : 0;
        var d = isLE ? -1 : 1;
        var s = buffer[offset + i];
        i += d;
        e = s & (1 << -nBits) - 1;
        s >>= -nBits;
        nBits += eLen;
        for (; nBits > 0; e = e * 256 + buffer[offset + i], i += d, nBits -= 8) {
        }
        m = e & (1 << -nBits) - 1;
        e >>= -nBits;
        nBits += mLen;
        for (; nBits > 0; m = m * 256 + buffer[offset + i], i += d, nBits -= 8) {
        }
        if (e === 0) {
          e = 1 - eBias;
        } else if (e === eMax) {
          return m ? NaN : (s ? -1 : 1) * Infinity;
        } else {
          m = m + Math.pow(2, mLen);
          e = e - eBias;
        }
        return (s ? -1 : 1) * m * Math.pow(2, e - mLen);
      };
      exports.write = function(buffer, value, offset, isLE, mLen, nBytes) {
        var e, m, c;
        var eLen = nBytes * 8 - mLen - 1;
        var eMax = (1 << eLen) - 1;
        var eBias = eMax >> 1;
        var rt = mLen === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0;
        var i = isLE ? 0 : nBytes - 1;
        var d = isLE ? 1 : -1;
        var s = value < 0 || value === 0 && 1 / value < 0 ? 1 : 0;
        value = Math.abs(value);
        if (isNaN(value) || value === Infinity) {
          m = isNaN(value) ? 1 : 0;
          e = eMax;
        } else {
          e = Math.floor(Math.log(value) / Math.LN2);
          if (value * (c = Math.pow(2, -e)) < 1) {
            e--;
            c *= 2;
          }
          if (e + eBias >= 1) {
            value += rt / c;
          } else {
            value += rt * Math.pow(2, 1 - eBias);
          }
          if (value * c >= 2) {
            e++;
            c /= 2;
          }
          if (e + eBias >= eMax) {
            m = 0;
            e = eMax;
          } else if (e + eBias >= 1) {
            m = (value * c - 1) * Math.pow(2, mLen);
            e = e + eBias;
          } else {
            m = value * Math.pow(2, eBias - 1) * Math.pow(2, mLen);
            e = 0;
          }
        }
        for (; mLen >= 8; buffer[offset + i] = m & 255, i += d, m /= 256, mLen -= 8) {
        }
        e = e << mLen | m;
        eLen += mLen;
        for (; eLen > 0; buffer[offset + i] = e & 255, i += d, e /= 256, eLen -= 8) {
        }
        buffer[offset + i - d] |= s * 128;
      };
    }
  });

  // node_modules/buffer/index.js
  var require_buffer = __commonJS({
    "node_modules/buffer/index.js"(exports) {
      "use strict";
      init_inject();
      var base64 = require_base64_js();
      var ieee754 = require_ieee754();
      var customInspectSymbol = typeof Symbol === "function" && typeof Symbol["for"] === "function" ? Symbol["for"]("nodejs.util.inspect.custom") : null;
      exports.Buffer = Buffer4;
      exports.SlowBuffer = SlowBuffer;
      exports.INSPECT_MAX_BYTES = 50;
      var K_MAX_LENGTH = 2147483647;
      exports.kMaxLength = K_MAX_LENGTH;
      Buffer4.TYPED_ARRAY_SUPPORT = typedArraySupport();
      if (!Buffer4.TYPED_ARRAY_SUPPORT && typeof console !== "undefined" && typeof console.error === "function") {
        console.error(
          "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
        );
      }
      function typedArraySupport() {
        try {
          const arr = new Uint8Array(1);
          const proto = { foo: function() {
            return 42;
          } };
          Object.setPrototypeOf(proto, Uint8Array.prototype);
          Object.setPrototypeOf(arr, proto);
          return arr.foo() === 42;
        } catch (e) {
          return false;
        }
      }
      Object.defineProperty(Buffer4.prototype, "parent", {
        enumerable: true,
        get: function() {
          if (!Buffer4.isBuffer(this)) return void 0;
          return this.buffer;
        }
      });
      Object.defineProperty(Buffer4.prototype, "offset", {
        enumerable: true,
        get: function() {
          if (!Buffer4.isBuffer(this)) return void 0;
          return this.byteOffset;
        }
      });
      function createBuffer(length) {
        if (length > K_MAX_LENGTH) {
          throw new RangeError('The value "' + length + '" is invalid for option "size"');
        }
        const buf = new Uint8Array(length);
        Object.setPrototypeOf(buf, Buffer4.prototype);
        return buf;
      }
      function Buffer4(arg, encodingOrOffset, length) {
        if (typeof arg === "number") {
          if (typeof encodingOrOffset === "string") {
            throw new TypeError(
              'The "string" argument must be of type string. Received type number'
            );
          }
          return allocUnsafe(arg);
        }
        return from(arg, encodingOrOffset, length);
      }
      Buffer4.poolSize = 8192;
      function from(value, encodingOrOffset, length) {
        if (typeof value === "string") {
          return fromString(value, encodingOrOffset);
        }
        if (ArrayBuffer.isView(value)) {
          return fromArrayView(value);
        }
        if (value == null) {
          throw new TypeError(
            "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof value
          );
        }
        if (isInstance(value, ArrayBuffer) || value && isInstance(value.buffer, ArrayBuffer)) {
          return fromArrayBuffer(value, encodingOrOffset, length);
        }
        if (typeof SharedArrayBuffer !== "undefined" && (isInstance(value, SharedArrayBuffer) || value && isInstance(value.buffer, SharedArrayBuffer))) {
          return fromArrayBuffer(value, encodingOrOffset, length);
        }
        if (typeof value === "number") {
          throw new TypeError(
            'The "value" argument must not be of type number. Received type number'
          );
        }
        const valueOf = value.valueOf && value.valueOf();
        if (valueOf != null && valueOf !== value) {
          return Buffer4.from(valueOf, encodingOrOffset, length);
        }
        const b = fromObject(value);
        if (b) return b;
        if (typeof Symbol !== "undefined" && Symbol.toPrimitive != null && typeof value[Symbol.toPrimitive] === "function") {
          return Buffer4.from(value[Symbol.toPrimitive]("string"), encodingOrOffset, length);
        }
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof value
        );
      }
      Buffer4.from = function(value, encodingOrOffset, length) {
        return from(value, encodingOrOffset, length);
      };
      Object.setPrototypeOf(Buffer4.prototype, Uint8Array.prototype);
      Object.setPrototypeOf(Buffer4, Uint8Array);
      function assertSize(size) {
        if (typeof size !== "number") {
          throw new TypeError('"size" argument must be of type number');
        } else if (size < 0) {
          throw new RangeError('The value "' + size + '" is invalid for option "size"');
        }
      }
      function alloc(size, fill, encoding) {
        assertSize(size);
        if (size <= 0) {
          return createBuffer(size);
        }
        if (fill !== void 0) {
          return typeof encoding === "string" ? createBuffer(size).fill(fill, encoding) : createBuffer(size).fill(fill);
        }
        return createBuffer(size);
      }
      Buffer4.alloc = function(size, fill, encoding) {
        return alloc(size, fill, encoding);
      };
      function allocUnsafe(size) {
        assertSize(size);
        return createBuffer(size < 0 ? 0 : checked(size) | 0);
      }
      Buffer4.allocUnsafe = function(size) {
        return allocUnsafe(size);
      };
      Buffer4.allocUnsafeSlow = function(size) {
        return allocUnsafe(size);
      };
      function fromString(string, encoding) {
        if (typeof encoding !== "string" || encoding === "") {
          encoding = "utf8";
        }
        if (!Buffer4.isEncoding(encoding)) {
          throw new TypeError("Unknown encoding: " + encoding);
        }
        const length = byteLength(string, encoding) | 0;
        let buf = createBuffer(length);
        const actual = buf.write(string, encoding);
        if (actual !== length) {
          buf = buf.slice(0, actual);
        }
        return buf;
      }
      function fromArrayLike(array) {
        const length = array.length < 0 ? 0 : checked(array.length) | 0;
        const buf = createBuffer(length);
        for (let i = 0; i < length; i += 1) {
          buf[i] = array[i] & 255;
        }
        return buf;
      }
      function fromArrayView(arrayView) {
        if (isInstance(arrayView, Uint8Array)) {
          const copy = new Uint8Array(arrayView);
          return fromArrayBuffer(copy.buffer, copy.byteOffset, copy.byteLength);
        }
        return fromArrayLike(arrayView);
      }
      function fromArrayBuffer(array, byteOffset, length) {
        if (byteOffset < 0 || array.byteLength < byteOffset) {
          throw new RangeError('"offset" is outside of buffer bounds');
        }
        if (array.byteLength < byteOffset + (length || 0)) {
          throw new RangeError('"length" is outside of buffer bounds');
        }
        let buf;
        if (byteOffset === void 0 && length === void 0) {
          buf = new Uint8Array(array);
        } else if (length === void 0) {
          buf = new Uint8Array(array, byteOffset);
        } else {
          buf = new Uint8Array(array, byteOffset, length);
        }
        Object.setPrototypeOf(buf, Buffer4.prototype);
        return buf;
      }
      function fromObject(obj) {
        if (Buffer4.isBuffer(obj)) {
          const len = checked(obj.length) | 0;
          const buf = createBuffer(len);
          if (buf.length === 0) {
            return buf;
          }
          obj.copy(buf, 0, 0, len);
          return buf;
        }
        if (obj.length !== void 0) {
          if (typeof obj.length !== "number" || numberIsNaN(obj.length)) {
            return createBuffer(0);
          }
          return fromArrayLike(obj);
        }
        if (obj.type === "Buffer" && Array.isArray(obj.data)) {
          return fromArrayLike(obj.data);
        }
      }
      function checked(length) {
        if (length >= K_MAX_LENGTH) {
          throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + K_MAX_LENGTH.toString(16) + " bytes");
        }
        return length | 0;
      }
      function SlowBuffer(length) {
        if (+length != length) {
          length = 0;
        }
        return Buffer4.alloc(+length);
      }
      Buffer4.isBuffer = function isBuffer(b) {
        return b != null && b._isBuffer === true && b !== Buffer4.prototype;
      };
      Buffer4.compare = function compare(a, b) {
        if (isInstance(a, Uint8Array)) a = Buffer4.from(a, a.offset, a.byteLength);
        if (isInstance(b, Uint8Array)) b = Buffer4.from(b, b.offset, b.byteLength);
        if (!Buffer4.isBuffer(a) || !Buffer4.isBuffer(b)) {
          throw new TypeError(
            'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
          );
        }
        if (a === b) return 0;
        let x = a.length;
        let y = b.length;
        for (let i = 0, len = Math.min(x, y); i < len; ++i) {
          if (a[i] !== b[i]) {
            x = a[i];
            y = b[i];
            break;
          }
        }
        if (x < y) return -1;
        if (y < x) return 1;
        return 0;
      };
      Buffer4.isEncoding = function isEncoding(encoding) {
        switch (String(encoding).toLowerCase()) {
          case "hex":
          case "utf8":
          case "utf-8":
          case "ascii":
          case "latin1":
          case "binary":
          case "base64":
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return true;
          default:
            return false;
        }
      };
      Buffer4.concat = function concat(list, length) {
        if (!Array.isArray(list)) {
          throw new TypeError('"list" argument must be an Array of Buffers');
        }
        if (list.length === 0) {
          return Buffer4.alloc(0);
        }
        let i;
        if (length === void 0) {
          length = 0;
          for (i = 0; i < list.length; ++i) {
            length += list[i].length;
          }
        }
        const buffer = Buffer4.allocUnsafe(length);
        let pos = 0;
        for (i = 0; i < list.length; ++i) {
          let buf = list[i];
          if (isInstance(buf, Uint8Array)) {
            if (pos + buf.length > buffer.length) {
              if (!Buffer4.isBuffer(buf)) buf = Buffer4.from(buf);
              buf.copy(buffer, pos);
            } else {
              Uint8Array.prototype.set.call(
                buffer,
                buf,
                pos
              );
            }
          } else if (!Buffer4.isBuffer(buf)) {
            throw new TypeError('"list" argument must be an Array of Buffers');
          } else {
            buf.copy(buffer, pos);
          }
          pos += buf.length;
        }
        return buffer;
      };
      function byteLength(string, encoding) {
        if (Buffer4.isBuffer(string)) {
          return string.length;
        }
        if (ArrayBuffer.isView(string) || isInstance(string, ArrayBuffer)) {
          return string.byteLength;
        }
        if (typeof string !== "string") {
          throw new TypeError(
            'The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type ' + typeof string
          );
        }
        const len = string.length;
        const mustMatch = arguments.length > 2 && arguments[2] === true;
        if (!mustMatch && len === 0) return 0;
        let loweredCase = false;
        for (; ; ) {
          switch (encoding) {
            case "ascii":
            case "latin1":
            case "binary":
              return len;
            case "utf8":
            case "utf-8":
              return utf8ToBytes(string).length;
            case "ucs2":
            case "ucs-2":
            case "utf16le":
            case "utf-16le":
              return len * 2;
            case "hex":
              return len >>> 1;
            case "base64":
              return base64ToBytes(string).length;
            default:
              if (loweredCase) {
                return mustMatch ? -1 : utf8ToBytes(string).length;
              }
              encoding = ("" + encoding).toLowerCase();
              loweredCase = true;
          }
        }
      }
      Buffer4.byteLength = byteLength;
      function slowToString(encoding, start, end) {
        let loweredCase = false;
        if (start === void 0 || start < 0) {
          start = 0;
        }
        if (start > this.length) {
          return "";
        }
        if (end === void 0 || end > this.length) {
          end = this.length;
        }
        if (end <= 0) {
          return "";
        }
        end >>>= 0;
        start >>>= 0;
        if (end <= start) {
          return "";
        }
        if (!encoding) encoding = "utf8";
        while (true) {
          switch (encoding) {
            case "hex":
              return hexSlice(this, start, end);
            case "utf8":
            case "utf-8":
              return utf8Slice(this, start, end);
            case "ascii":
              return asciiSlice(this, start, end);
            case "latin1":
            case "binary":
              return latin1Slice(this, start, end);
            case "base64":
              return base64Slice(this, start, end);
            case "ucs2":
            case "ucs-2":
            case "utf16le":
            case "utf-16le":
              return utf16leSlice(this, start, end);
            default:
              if (loweredCase) throw new TypeError("Unknown encoding: " + encoding);
              encoding = (encoding + "").toLowerCase();
              loweredCase = true;
          }
        }
      }
      Buffer4.prototype._isBuffer = true;
      function swap(b, n, m) {
        const i = b[n];
        b[n] = b[m];
        b[m] = i;
      }
      Buffer4.prototype.swap16 = function swap16() {
        const len = this.length;
        if (len % 2 !== 0) {
          throw new RangeError("Buffer size must be a multiple of 16-bits");
        }
        for (let i = 0; i < len; i += 2) {
          swap(this, i, i + 1);
        }
        return this;
      };
      Buffer4.prototype.swap32 = function swap32() {
        const len = this.length;
        if (len % 4 !== 0) {
          throw new RangeError("Buffer size must be a multiple of 32-bits");
        }
        for (let i = 0; i < len; i += 4) {
          swap(this, i, i + 3);
          swap(this, i + 1, i + 2);
        }
        return this;
      };
      Buffer4.prototype.swap64 = function swap64() {
        const len = this.length;
        if (len % 8 !== 0) {
          throw new RangeError("Buffer size must be a multiple of 64-bits");
        }
        for (let i = 0; i < len; i += 8) {
          swap(this, i, i + 7);
          swap(this, i + 1, i + 6);
          swap(this, i + 2, i + 5);
          swap(this, i + 3, i + 4);
        }
        return this;
      };
      Buffer4.prototype.toString = function toString() {
        const length = this.length;
        if (length === 0) return "";
        if (arguments.length === 0) return utf8Slice(this, 0, length);
        return slowToString.apply(this, arguments);
      };
      Buffer4.prototype.toLocaleString = Buffer4.prototype.toString;
      Buffer4.prototype.equals = function equals(b) {
        if (!Buffer4.isBuffer(b)) throw new TypeError("Argument must be a Buffer");
        if (this === b) return true;
        return Buffer4.compare(this, b) === 0;
      };
      Buffer4.prototype.inspect = function inspect() {
        let str = "";
        const max = exports.INSPECT_MAX_BYTES;
        str = this.toString("hex", 0, max).replace(/(.{2})/g, "$1 ").trim();
        if (this.length > max) str += " ... ";
        return "<Buffer " + str + ">";
      };
      if (customInspectSymbol) {
        Buffer4.prototype[customInspectSymbol] = Buffer4.prototype.inspect;
      }
      Buffer4.prototype.compare = function compare(target, start, end, thisStart, thisEnd) {
        if (isInstance(target, Uint8Array)) {
          target = Buffer4.from(target, target.offset, target.byteLength);
        }
        if (!Buffer4.isBuffer(target)) {
          throw new TypeError(
            'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof target
          );
        }
        if (start === void 0) {
          start = 0;
        }
        if (end === void 0) {
          end = target ? target.length : 0;
        }
        if (thisStart === void 0) {
          thisStart = 0;
        }
        if (thisEnd === void 0) {
          thisEnd = this.length;
        }
        if (start < 0 || end > target.length || thisStart < 0 || thisEnd > this.length) {
          throw new RangeError("out of range index");
        }
        if (thisStart >= thisEnd && start >= end) {
          return 0;
        }
        if (thisStart >= thisEnd) {
          return -1;
        }
        if (start >= end) {
          return 1;
        }
        start >>>= 0;
        end >>>= 0;
        thisStart >>>= 0;
        thisEnd >>>= 0;
        if (this === target) return 0;
        let x = thisEnd - thisStart;
        let y = end - start;
        const len = Math.min(x, y);
        const thisCopy = this.slice(thisStart, thisEnd);
        const targetCopy = target.slice(start, end);
        for (let i = 0; i < len; ++i) {
          if (thisCopy[i] !== targetCopy[i]) {
            x = thisCopy[i];
            y = targetCopy[i];
            break;
          }
        }
        if (x < y) return -1;
        if (y < x) return 1;
        return 0;
      };
      function bidirectionalIndexOf(buffer, val, byteOffset, encoding, dir) {
        if (buffer.length === 0) return -1;
        if (typeof byteOffset === "string") {
          encoding = byteOffset;
          byteOffset = 0;
        } else if (byteOffset > 2147483647) {
          byteOffset = 2147483647;
        } else if (byteOffset < -2147483648) {
          byteOffset = -2147483648;
        }
        byteOffset = +byteOffset;
        if (numberIsNaN(byteOffset)) {
          byteOffset = dir ? 0 : buffer.length - 1;
        }
        if (byteOffset < 0) byteOffset = buffer.length + byteOffset;
        if (byteOffset >= buffer.length) {
          if (dir) return -1;
          else byteOffset = buffer.length - 1;
        } else if (byteOffset < 0) {
          if (dir) byteOffset = 0;
          else return -1;
        }
        if (typeof val === "string") {
          val = Buffer4.from(val, encoding);
        }
        if (Buffer4.isBuffer(val)) {
          if (val.length === 0) {
            return -1;
          }
          return arrayIndexOf(buffer, val, byteOffset, encoding, dir);
        } else if (typeof val === "number") {
          val = val & 255;
          if (typeof Uint8Array.prototype.indexOf === "function") {
            if (dir) {
              return Uint8Array.prototype.indexOf.call(buffer, val, byteOffset);
            } else {
              return Uint8Array.prototype.lastIndexOf.call(buffer, val, byteOffset);
            }
          }
          return arrayIndexOf(buffer, [val], byteOffset, encoding, dir);
        }
        throw new TypeError("val must be string, number or Buffer");
      }
      function arrayIndexOf(arr, val, byteOffset, encoding, dir) {
        let indexSize = 1;
        let arrLength = arr.length;
        let valLength = val.length;
        if (encoding !== void 0) {
          encoding = String(encoding).toLowerCase();
          if (encoding === "ucs2" || encoding === "ucs-2" || encoding === "utf16le" || encoding === "utf-16le") {
            if (arr.length < 2 || val.length < 2) {
              return -1;
            }
            indexSize = 2;
            arrLength /= 2;
            valLength /= 2;
            byteOffset /= 2;
          }
        }
        function read(buf, i2) {
          if (indexSize === 1) {
            return buf[i2];
          } else {
            return buf.readUInt16BE(i2 * indexSize);
          }
        }
        let i;
        if (dir) {
          let foundIndex = -1;
          for (i = byteOffset; i < arrLength; i++) {
            if (read(arr, i) === read(val, foundIndex === -1 ? 0 : i - foundIndex)) {
              if (foundIndex === -1) foundIndex = i;
              if (i - foundIndex + 1 === valLength) return foundIndex * indexSize;
            } else {
              if (foundIndex !== -1) i -= i - foundIndex;
              foundIndex = -1;
            }
          }
        } else {
          if (byteOffset + valLength > arrLength) byteOffset = arrLength - valLength;
          for (i = byteOffset; i >= 0; i--) {
            let found = true;
            for (let j = 0; j < valLength; j++) {
              if (read(arr, i + j) !== read(val, j)) {
                found = false;
                break;
              }
            }
            if (found) return i;
          }
        }
        return -1;
      }
      Buffer4.prototype.includes = function includes(val, byteOffset, encoding) {
        return this.indexOf(val, byteOffset, encoding) !== -1;
      };
      Buffer4.prototype.indexOf = function indexOf(val, byteOffset, encoding) {
        return bidirectionalIndexOf(this, val, byteOffset, encoding, true);
      };
      Buffer4.prototype.lastIndexOf = function lastIndexOf(val, byteOffset, encoding) {
        return bidirectionalIndexOf(this, val, byteOffset, encoding, false);
      };
      function hexWrite(buf, string, offset, length) {
        offset = Number(offset) || 0;
        const remaining = buf.length - offset;
        if (!length) {
          length = remaining;
        } else {
          length = Number(length);
          if (length > remaining) {
            length = remaining;
          }
        }
        const strLen = string.length;
        if (length > strLen / 2) {
          length = strLen / 2;
        }
        let i;
        for (i = 0; i < length; ++i) {
          const parsed = parseInt(string.substr(i * 2, 2), 16);
          if (numberIsNaN(parsed)) return i;
          buf[offset + i] = parsed;
        }
        return i;
      }
      function utf8Write(buf, string, offset, length) {
        return blitBuffer(utf8ToBytes(string, buf.length - offset), buf, offset, length);
      }
      function asciiWrite(buf, string, offset, length) {
        return blitBuffer(asciiToBytes(string), buf, offset, length);
      }
      function base64Write(buf, string, offset, length) {
        return blitBuffer(base64ToBytes(string), buf, offset, length);
      }
      function ucs2Write(buf, string, offset, length) {
        return blitBuffer(utf16leToBytes(string, buf.length - offset), buf, offset, length);
      }
      Buffer4.prototype.write = function write(string, offset, length, encoding) {
        if (offset === void 0) {
          encoding = "utf8";
          length = this.length;
          offset = 0;
        } else if (length === void 0 && typeof offset === "string") {
          encoding = offset;
          length = this.length;
          offset = 0;
        } else if (isFinite(offset)) {
          offset = offset >>> 0;
          if (isFinite(length)) {
            length = length >>> 0;
            if (encoding === void 0) encoding = "utf8";
          } else {
            encoding = length;
            length = void 0;
          }
        } else {
          throw new Error(
            "Buffer.write(string, encoding, offset[, length]) is no longer supported"
          );
        }
        const remaining = this.length - offset;
        if (length === void 0 || length > remaining) length = remaining;
        if (string.length > 0 && (length < 0 || offset < 0) || offset > this.length) {
          throw new RangeError("Attempt to write outside buffer bounds");
        }
        if (!encoding) encoding = "utf8";
        let loweredCase = false;
        for (; ; ) {
          switch (encoding) {
            case "hex":
              return hexWrite(this, string, offset, length);
            case "utf8":
            case "utf-8":
              return utf8Write(this, string, offset, length);
            case "ascii":
            case "latin1":
            case "binary":
              return asciiWrite(this, string, offset, length);
            case "base64":
              return base64Write(this, string, offset, length);
            case "ucs2":
            case "ucs-2":
            case "utf16le":
            case "utf-16le":
              return ucs2Write(this, string, offset, length);
            default:
              if (loweredCase) throw new TypeError("Unknown encoding: " + encoding);
              encoding = ("" + encoding).toLowerCase();
              loweredCase = true;
          }
        }
      };
      Buffer4.prototype.toJSON = function toJSON() {
        return {
          type: "Buffer",
          data: Array.prototype.slice.call(this._arr || this, 0)
        };
      };
      function base64Slice(buf, start, end) {
        if (start === 0 && end === buf.length) {
          return base64.fromByteArray(buf);
        } else {
          return base64.fromByteArray(buf.slice(start, end));
        }
      }
      function utf8Slice(buf, start, end) {
        end = Math.min(buf.length, end);
        const res = [];
        let i = start;
        while (i < end) {
          const firstByte = buf[i];
          let codePoint = null;
          let bytesPerSequence = firstByte > 239 ? 4 : firstByte > 223 ? 3 : firstByte > 191 ? 2 : 1;
          if (i + bytesPerSequence <= end) {
            let secondByte, thirdByte, fourthByte, tempCodePoint;
            switch (bytesPerSequence) {
              case 1:
                if (firstByte < 128) {
                  codePoint = firstByte;
                }
                break;
              case 2:
                secondByte = buf[i + 1];
                if ((secondByte & 192) === 128) {
                  tempCodePoint = (firstByte & 31) << 6 | secondByte & 63;
                  if (tempCodePoint > 127) {
                    codePoint = tempCodePoint;
                  }
                }
                break;
              case 3:
                secondByte = buf[i + 1];
                thirdByte = buf[i + 2];
                if ((secondByte & 192) === 128 && (thirdByte & 192) === 128) {
                  tempCodePoint = (firstByte & 15) << 12 | (secondByte & 63) << 6 | thirdByte & 63;
                  if (tempCodePoint > 2047 && (tempCodePoint < 55296 || tempCodePoint > 57343)) {
                    codePoint = tempCodePoint;
                  }
                }
                break;
              case 4:
                secondByte = buf[i + 1];
                thirdByte = buf[i + 2];
                fourthByte = buf[i + 3];
                if ((secondByte & 192) === 128 && (thirdByte & 192) === 128 && (fourthByte & 192) === 128) {
                  tempCodePoint = (firstByte & 15) << 18 | (secondByte & 63) << 12 | (thirdByte & 63) << 6 | fourthByte & 63;
                  if (tempCodePoint > 65535 && tempCodePoint < 1114112) {
                    codePoint = tempCodePoint;
                  }
                }
            }
          }
          if (codePoint === null) {
            codePoint = 65533;
            bytesPerSequence = 1;
          } else if (codePoint > 65535) {
            codePoint -= 65536;
            res.push(codePoint >>> 10 & 1023 | 55296);
            codePoint = 56320 | codePoint & 1023;
          }
          res.push(codePoint);
          i += bytesPerSequence;
        }
        return decodeCodePointsArray(res);
      }
      var MAX_ARGUMENTS_LENGTH = 4096;
      function decodeCodePointsArray(codePoints) {
        const len = codePoints.length;
        if (len <= MAX_ARGUMENTS_LENGTH) {
          return String.fromCharCode.apply(String, codePoints);
        }
        let res = "";
        let i = 0;
        while (i < len) {
          res += String.fromCharCode.apply(
            String,
            codePoints.slice(i, i += MAX_ARGUMENTS_LENGTH)
          );
        }
        return res;
      }
      function asciiSlice(buf, start, end) {
        let ret = "";
        end = Math.min(buf.length, end);
        for (let i = start; i < end; ++i) {
          ret += String.fromCharCode(buf[i] & 127);
        }
        return ret;
      }
      function latin1Slice(buf, start, end) {
        let ret = "";
        end = Math.min(buf.length, end);
        for (let i = start; i < end; ++i) {
          ret += String.fromCharCode(buf[i]);
        }
        return ret;
      }
      function hexSlice(buf, start, end) {
        const len = buf.length;
        if (!start || start < 0) start = 0;
        if (!end || end < 0 || end > len) end = len;
        let out = "";
        for (let i = start; i < end; ++i) {
          out += hexSliceLookupTable[buf[i]];
        }
        return out;
      }
      function utf16leSlice(buf, start, end) {
        const bytes = buf.slice(start, end);
        let res = "";
        for (let i = 0; i < bytes.length - 1; i += 2) {
          res += String.fromCharCode(bytes[i] + bytes[i + 1] * 256);
        }
        return res;
      }
      Buffer4.prototype.slice = function slice(start, end) {
        const len = this.length;
        start = ~~start;
        end = end === void 0 ? len : ~~end;
        if (start < 0) {
          start += len;
          if (start < 0) start = 0;
        } else if (start > len) {
          start = len;
        }
        if (end < 0) {
          end += len;
          if (end < 0) end = 0;
        } else if (end > len) {
          end = len;
        }
        if (end < start) end = start;
        const newBuf = this.subarray(start, end);
        Object.setPrototypeOf(newBuf, Buffer4.prototype);
        return newBuf;
      };
      function checkOffset(offset, ext, length) {
        if (offset % 1 !== 0 || offset < 0) throw new RangeError("offset is not uint");
        if (offset + ext > length) throw new RangeError("Trying to access beyond buffer length");
      }
      Buffer4.prototype.readUintLE = Buffer4.prototype.readUIntLE = function readUIntLE(offset, byteLength2, noAssert) {
        offset = offset >>> 0;
        byteLength2 = byteLength2 >>> 0;
        if (!noAssert) checkOffset(offset, byteLength2, this.length);
        let val = this[offset];
        let mul = 1;
        let i = 0;
        while (++i < byteLength2 && (mul *= 256)) {
          val += this[offset + i] * mul;
        }
        return val;
      };
      Buffer4.prototype.readUintBE = Buffer4.prototype.readUIntBE = function readUIntBE(offset, byteLength2, noAssert) {
        offset = offset >>> 0;
        byteLength2 = byteLength2 >>> 0;
        if (!noAssert) {
          checkOffset(offset, byteLength2, this.length);
        }
        let val = this[offset + --byteLength2];
        let mul = 1;
        while (byteLength2 > 0 && (mul *= 256)) {
          val += this[offset + --byteLength2] * mul;
        }
        return val;
      };
      Buffer4.prototype.readUint8 = Buffer4.prototype.readUInt8 = function readUInt8(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 1, this.length);
        return this[offset];
      };
      Buffer4.prototype.readUint16LE = Buffer4.prototype.readUInt16LE = function readUInt16LE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 2, this.length);
        return this[offset] | this[offset + 1] << 8;
      };
      Buffer4.prototype.readUint16BE = Buffer4.prototype.readUInt16BE = function readUInt16BE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 2, this.length);
        return this[offset] << 8 | this[offset + 1];
      };
      Buffer4.prototype.readUint32LE = Buffer4.prototype.readUInt32LE = function readUInt32LE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 4, this.length);
        return (this[offset] | this[offset + 1] << 8 | this[offset + 2] << 16) + this[offset + 3] * 16777216;
      };
      Buffer4.prototype.readUint32BE = Buffer4.prototype.readUInt32BE = function readUInt32BE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 4, this.length);
        return this[offset] * 16777216 + (this[offset + 1] << 16 | this[offset + 2] << 8 | this[offset + 3]);
      };
      Buffer4.prototype.readBigUInt64LE = defineBigIntMethod(function readBigUInt64LE(offset) {
        offset = offset >>> 0;
        validateNumber(offset, "offset");
        const first = this[offset];
        const last = this[offset + 7];
        if (first === void 0 || last === void 0) {
          boundsError(offset, this.length - 8);
        }
        const lo = first + this[++offset] * 2 ** 8 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 24;
        const hi = this[++offset] + this[++offset] * 2 ** 8 + this[++offset] * 2 ** 16 + last * 2 ** 24;
        return BigInt(lo) + (BigInt(hi) << BigInt(32));
      });
      Buffer4.prototype.readBigUInt64BE = defineBigIntMethod(function readBigUInt64BE(offset) {
        offset = offset >>> 0;
        validateNumber(offset, "offset");
        const first = this[offset];
        const last = this[offset + 7];
        if (first === void 0 || last === void 0) {
          boundsError(offset, this.length - 8);
        }
        const hi = first * 2 ** 24 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + this[++offset];
        const lo = this[++offset] * 2 ** 24 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + last;
        return (BigInt(hi) << BigInt(32)) + BigInt(lo);
      });
      Buffer4.prototype.readIntLE = function readIntLE(offset, byteLength2, noAssert) {
        offset = offset >>> 0;
        byteLength2 = byteLength2 >>> 0;
        if (!noAssert) checkOffset(offset, byteLength2, this.length);
        let val = this[offset];
        let mul = 1;
        let i = 0;
        while (++i < byteLength2 && (mul *= 256)) {
          val += this[offset + i] * mul;
        }
        mul *= 128;
        if (val >= mul) val -= Math.pow(2, 8 * byteLength2);
        return val;
      };
      Buffer4.prototype.readIntBE = function readIntBE(offset, byteLength2, noAssert) {
        offset = offset >>> 0;
        byteLength2 = byteLength2 >>> 0;
        if (!noAssert) checkOffset(offset, byteLength2, this.length);
        let i = byteLength2;
        let mul = 1;
        let val = this[offset + --i];
        while (i > 0 && (mul *= 256)) {
          val += this[offset + --i] * mul;
        }
        mul *= 128;
        if (val >= mul) val -= Math.pow(2, 8 * byteLength2);
        return val;
      };
      Buffer4.prototype.readInt8 = function readInt8(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 1, this.length);
        if (!(this[offset] & 128)) return this[offset];
        return (255 - this[offset] + 1) * -1;
      };
      Buffer4.prototype.readInt16LE = function readInt16LE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 2, this.length);
        const val = this[offset] | this[offset + 1] << 8;
        return val & 32768 ? val | 4294901760 : val;
      };
      Buffer4.prototype.readInt16BE = function readInt16BE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 2, this.length);
        const val = this[offset + 1] | this[offset] << 8;
        return val & 32768 ? val | 4294901760 : val;
      };
      Buffer4.prototype.readInt32LE = function readInt32LE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 4, this.length);
        return this[offset] | this[offset + 1] << 8 | this[offset + 2] << 16 | this[offset + 3] << 24;
      };
      Buffer4.prototype.readInt32BE = function readInt32BE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 4, this.length);
        return this[offset] << 24 | this[offset + 1] << 16 | this[offset + 2] << 8 | this[offset + 3];
      };
      Buffer4.prototype.readBigInt64LE = defineBigIntMethod(function readBigInt64LE(offset) {
        offset = offset >>> 0;
        validateNumber(offset, "offset");
        const first = this[offset];
        const last = this[offset + 7];
        if (first === void 0 || last === void 0) {
          boundsError(offset, this.length - 8);
        }
        const val = this[offset + 4] + this[offset + 5] * 2 ** 8 + this[offset + 6] * 2 ** 16 + (last << 24);
        return (BigInt(val) << BigInt(32)) + BigInt(first + this[++offset] * 2 ** 8 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 24);
      });
      Buffer4.prototype.readBigInt64BE = defineBigIntMethod(function readBigInt64BE(offset) {
        offset = offset >>> 0;
        validateNumber(offset, "offset");
        const first = this[offset];
        const last = this[offset + 7];
        if (first === void 0 || last === void 0) {
          boundsError(offset, this.length - 8);
        }
        const val = (first << 24) + // Overflow
        this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + this[++offset];
        return (BigInt(val) << BigInt(32)) + BigInt(this[++offset] * 2 ** 24 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + last);
      });
      Buffer4.prototype.readFloatLE = function readFloatLE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 4, this.length);
        return ieee754.read(this, offset, true, 23, 4);
      };
      Buffer4.prototype.readFloatBE = function readFloatBE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 4, this.length);
        return ieee754.read(this, offset, false, 23, 4);
      };
      Buffer4.prototype.readDoubleLE = function readDoubleLE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 8, this.length);
        return ieee754.read(this, offset, true, 52, 8);
      };
      Buffer4.prototype.readDoubleBE = function readDoubleBE(offset, noAssert) {
        offset = offset >>> 0;
        if (!noAssert) checkOffset(offset, 8, this.length);
        return ieee754.read(this, offset, false, 52, 8);
      };
      function checkInt(buf, value, offset, ext, max, min) {
        if (!Buffer4.isBuffer(buf)) throw new TypeError('"buffer" argument must be a Buffer instance');
        if (value > max || value < min) throw new RangeError('"value" argument is out of bounds');
        if (offset + ext > buf.length) throw new RangeError("Index out of range");
      }
      Buffer4.prototype.writeUintLE = Buffer4.prototype.writeUIntLE = function writeUIntLE(value, offset, byteLength2, noAssert) {
        value = +value;
        offset = offset >>> 0;
        byteLength2 = byteLength2 >>> 0;
        if (!noAssert) {
          const maxBytes = Math.pow(2, 8 * byteLength2) - 1;
          checkInt(this, value, offset, byteLength2, maxBytes, 0);
        }
        let mul = 1;
        let i = 0;
        this[offset] = value & 255;
        while (++i < byteLength2 && (mul *= 256)) {
          this[offset + i] = value / mul & 255;
        }
        return offset + byteLength2;
      };
      Buffer4.prototype.writeUintBE = Buffer4.prototype.writeUIntBE = function writeUIntBE(value, offset, byteLength2, noAssert) {
        value = +value;
        offset = offset >>> 0;
        byteLength2 = byteLength2 >>> 0;
        if (!noAssert) {
          const maxBytes = Math.pow(2, 8 * byteLength2) - 1;
          checkInt(this, value, offset, byteLength2, maxBytes, 0);
        }
        let i = byteLength2 - 1;
        let mul = 1;
        this[offset + i] = value & 255;
        while (--i >= 0 && (mul *= 256)) {
          this[offset + i] = value / mul & 255;
        }
        return offset + byteLength2;
      };
      Buffer4.prototype.writeUint8 = Buffer4.prototype.writeUInt8 = function writeUInt8(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 1, 255, 0);
        this[offset] = value & 255;
        return offset + 1;
      };
      Buffer4.prototype.writeUint16LE = Buffer4.prototype.writeUInt16LE = function writeUInt16LE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 2, 65535, 0);
        this[offset] = value & 255;
        this[offset + 1] = value >>> 8;
        return offset + 2;
      };
      Buffer4.prototype.writeUint16BE = Buffer4.prototype.writeUInt16BE = function writeUInt16BE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 2, 65535, 0);
        this[offset] = value >>> 8;
        this[offset + 1] = value & 255;
        return offset + 2;
      };
      Buffer4.prototype.writeUint32LE = Buffer4.prototype.writeUInt32LE = function writeUInt32LE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 4, 4294967295, 0);
        this[offset + 3] = value >>> 24;
        this[offset + 2] = value >>> 16;
        this[offset + 1] = value >>> 8;
        this[offset] = value & 255;
        return offset + 4;
      };
      Buffer4.prototype.writeUint32BE = Buffer4.prototype.writeUInt32BE = function writeUInt32BE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 4, 4294967295, 0);
        this[offset] = value >>> 24;
        this[offset + 1] = value >>> 16;
        this[offset + 2] = value >>> 8;
        this[offset + 3] = value & 255;
        return offset + 4;
      };
      function wrtBigUInt64LE(buf, value, offset, min, max) {
        checkIntBI(value, min, max, buf, offset, 7);
        let lo = Number(value & BigInt(4294967295));
        buf[offset++] = lo;
        lo = lo >> 8;
        buf[offset++] = lo;
        lo = lo >> 8;
        buf[offset++] = lo;
        lo = lo >> 8;
        buf[offset++] = lo;
        let hi = Number(value >> BigInt(32) & BigInt(4294967295));
        buf[offset++] = hi;
        hi = hi >> 8;
        buf[offset++] = hi;
        hi = hi >> 8;
        buf[offset++] = hi;
        hi = hi >> 8;
        buf[offset++] = hi;
        return offset;
      }
      function wrtBigUInt64BE(buf, value, offset, min, max) {
        checkIntBI(value, min, max, buf, offset, 7);
        let lo = Number(value & BigInt(4294967295));
        buf[offset + 7] = lo;
        lo = lo >> 8;
        buf[offset + 6] = lo;
        lo = lo >> 8;
        buf[offset + 5] = lo;
        lo = lo >> 8;
        buf[offset + 4] = lo;
        let hi = Number(value >> BigInt(32) & BigInt(4294967295));
        buf[offset + 3] = hi;
        hi = hi >> 8;
        buf[offset + 2] = hi;
        hi = hi >> 8;
        buf[offset + 1] = hi;
        hi = hi >> 8;
        buf[offset] = hi;
        return offset + 8;
      }
      Buffer4.prototype.writeBigUInt64LE = defineBigIntMethod(function writeBigUInt64LE(value, offset = 0) {
        return wrtBigUInt64LE(this, value, offset, BigInt(0), BigInt("0xffffffffffffffff"));
      });
      Buffer4.prototype.writeBigUInt64BE = defineBigIntMethod(function writeBigUInt64BE(value, offset = 0) {
        return wrtBigUInt64BE(this, value, offset, BigInt(0), BigInt("0xffffffffffffffff"));
      });
      Buffer4.prototype.writeIntLE = function writeIntLE(value, offset, byteLength2, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) {
          const limit = Math.pow(2, 8 * byteLength2 - 1);
          checkInt(this, value, offset, byteLength2, limit - 1, -limit);
        }
        let i = 0;
        let mul = 1;
        let sub = 0;
        this[offset] = value & 255;
        while (++i < byteLength2 && (mul *= 256)) {
          if (value < 0 && sub === 0 && this[offset + i - 1] !== 0) {
            sub = 1;
          }
          this[offset + i] = (value / mul >> 0) - sub & 255;
        }
        return offset + byteLength2;
      };
      Buffer4.prototype.writeIntBE = function writeIntBE(value, offset, byteLength2, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) {
          const limit = Math.pow(2, 8 * byteLength2 - 1);
          checkInt(this, value, offset, byteLength2, limit - 1, -limit);
        }
        let i = byteLength2 - 1;
        let mul = 1;
        let sub = 0;
        this[offset + i] = value & 255;
        while (--i >= 0 && (mul *= 256)) {
          if (value < 0 && sub === 0 && this[offset + i + 1] !== 0) {
            sub = 1;
          }
          this[offset + i] = (value / mul >> 0) - sub & 255;
        }
        return offset + byteLength2;
      };
      Buffer4.prototype.writeInt8 = function writeInt8(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 1, 127, -128);
        if (value < 0) value = 255 + value + 1;
        this[offset] = value & 255;
        return offset + 1;
      };
      Buffer4.prototype.writeInt16LE = function writeInt16LE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 2, 32767, -32768);
        this[offset] = value & 255;
        this[offset + 1] = value >>> 8;
        return offset + 2;
      };
      Buffer4.prototype.writeInt16BE = function writeInt16BE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 2, 32767, -32768);
        this[offset] = value >>> 8;
        this[offset + 1] = value & 255;
        return offset + 2;
      };
      Buffer4.prototype.writeInt32LE = function writeInt32LE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 4, 2147483647, -2147483648);
        this[offset] = value & 255;
        this[offset + 1] = value >>> 8;
        this[offset + 2] = value >>> 16;
        this[offset + 3] = value >>> 24;
        return offset + 4;
      };
      Buffer4.prototype.writeInt32BE = function writeInt32BE(value, offset, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) checkInt(this, value, offset, 4, 2147483647, -2147483648);
        if (value < 0) value = 4294967295 + value + 1;
        this[offset] = value >>> 24;
        this[offset + 1] = value >>> 16;
        this[offset + 2] = value >>> 8;
        this[offset + 3] = value & 255;
        return offset + 4;
      };
      Buffer4.prototype.writeBigInt64LE = defineBigIntMethod(function writeBigInt64LE(value, offset = 0) {
        return wrtBigUInt64LE(this, value, offset, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
      });
      Buffer4.prototype.writeBigInt64BE = defineBigIntMethod(function writeBigInt64BE(value, offset = 0) {
        return wrtBigUInt64BE(this, value, offset, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
      });
      function checkIEEE754(buf, value, offset, ext, max, min) {
        if (offset + ext > buf.length) throw new RangeError("Index out of range");
        if (offset < 0) throw new RangeError("Index out of range");
      }
      function writeFloat(buf, value, offset, littleEndian, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) {
          checkIEEE754(buf, value, offset, 4, 34028234663852886e22, -34028234663852886e22);
        }
        ieee754.write(buf, value, offset, littleEndian, 23, 4);
        return offset + 4;
      }
      Buffer4.prototype.writeFloatLE = function writeFloatLE(value, offset, noAssert) {
        return writeFloat(this, value, offset, true, noAssert);
      };
      Buffer4.prototype.writeFloatBE = function writeFloatBE(value, offset, noAssert) {
        return writeFloat(this, value, offset, false, noAssert);
      };
      function writeDouble(buf, value, offset, littleEndian, noAssert) {
        value = +value;
        offset = offset >>> 0;
        if (!noAssert) {
          checkIEEE754(buf, value, offset, 8, 17976931348623157e292, -17976931348623157e292);
        }
        ieee754.write(buf, value, offset, littleEndian, 52, 8);
        return offset + 8;
      }
      Buffer4.prototype.writeDoubleLE = function writeDoubleLE(value, offset, noAssert) {
        return writeDouble(this, value, offset, true, noAssert);
      };
      Buffer4.prototype.writeDoubleBE = function writeDoubleBE(value, offset, noAssert) {
        return writeDouble(this, value, offset, false, noAssert);
      };
      Buffer4.prototype.copy = function copy(target, targetStart, start, end) {
        if (!Buffer4.isBuffer(target)) throw new TypeError("argument should be a Buffer");
        if (!start) start = 0;
        if (!end && end !== 0) end = this.length;
        if (targetStart >= target.length) targetStart = target.length;
        if (!targetStart) targetStart = 0;
        if (end > 0 && end < start) end = start;
        if (end === start) return 0;
        if (target.length === 0 || this.length === 0) return 0;
        if (targetStart < 0) {
          throw new RangeError("targetStart out of bounds");
        }
        if (start < 0 || start >= this.length) throw new RangeError("Index out of range");
        if (end < 0) throw new RangeError("sourceEnd out of bounds");
        if (end > this.length) end = this.length;
        if (target.length - targetStart < end - start) {
          end = target.length - targetStart + start;
        }
        const len = end - start;
        if (this === target && typeof Uint8Array.prototype.copyWithin === "function") {
          this.copyWithin(targetStart, start, end);
        } else {
          Uint8Array.prototype.set.call(
            target,
            this.subarray(start, end),
            targetStart
          );
        }
        return len;
      };
      Buffer4.prototype.fill = function fill(val, start, end, encoding) {
        if (typeof val === "string") {
          if (typeof start === "string") {
            encoding = start;
            start = 0;
            end = this.length;
          } else if (typeof end === "string") {
            encoding = end;
            end = this.length;
          }
          if (encoding !== void 0 && typeof encoding !== "string") {
            throw new TypeError("encoding must be a string");
          }
          if (typeof encoding === "string" && !Buffer4.isEncoding(encoding)) {
            throw new TypeError("Unknown encoding: " + encoding);
          }
          if (val.length === 1) {
            const code = val.charCodeAt(0);
            if (encoding === "utf8" && code < 128 || encoding === "latin1") {
              val = code;
            }
          }
        } else if (typeof val === "number") {
          val = val & 255;
        } else if (typeof val === "boolean") {
          val = Number(val);
        }
        if (start < 0 || this.length < start || this.length < end) {
          throw new RangeError("Out of range index");
        }
        if (end <= start) {
          return this;
        }
        start = start >>> 0;
        end = end === void 0 ? this.length : end >>> 0;
        if (!val) val = 0;
        let i;
        if (typeof val === "number") {
          for (i = start; i < end; ++i) {
            this[i] = val;
          }
        } else {
          const bytes = Buffer4.isBuffer(val) ? val : Buffer4.from(val, encoding);
          const len = bytes.length;
          if (len === 0) {
            throw new TypeError('The value "' + val + '" is invalid for argument "value"');
          }
          for (i = 0; i < end - start; ++i) {
            this[i + start] = bytes[i % len];
          }
        }
        return this;
      };
      var errors = {};
      function E(sym, getMessage, Base) {
        errors[sym] = class NodeError extends Base {
          constructor() {
            super();
            Object.defineProperty(this, "message", {
              value: getMessage.apply(this, arguments),
              writable: true,
              configurable: true
            });
            this.name = `${this.name} [${sym}]`;
            this.stack;
            delete this.name;
          }
          get code() {
            return sym;
          }
          set code(value) {
            Object.defineProperty(this, "code", {
              configurable: true,
              enumerable: true,
              value,
              writable: true
            });
          }
          toString() {
            return `${this.name} [${sym}]: ${this.message}`;
          }
        };
      }
      E(
        "ERR_BUFFER_OUT_OF_BOUNDS",
        function(name) {
          if (name) {
            return `${name} is outside of buffer bounds`;
          }
          return "Attempt to access memory outside buffer bounds";
        },
        RangeError
      );
      E(
        "ERR_INVALID_ARG_TYPE",
        function(name, actual) {
          return `The "${name}" argument must be of type number. Received type ${typeof actual}`;
        },
        TypeError
      );
      E(
        "ERR_OUT_OF_RANGE",
        function(str, range, input) {
          let msg = `The value of "${str}" is out of range.`;
          let received = input;
          if (Number.isInteger(input) && Math.abs(input) > 2 ** 32) {
            received = addNumericalSeparator(String(input));
          } else if (typeof input === "bigint") {
            received = String(input);
            if (input > BigInt(2) ** BigInt(32) || input < -(BigInt(2) ** BigInt(32))) {
              received = addNumericalSeparator(received);
            }
            received += "n";
          }
          msg += ` It must be ${range}. Received ${received}`;
          return msg;
        },
        RangeError
      );
      function addNumericalSeparator(val) {
        let res = "";
        let i = val.length;
        const start = val[0] === "-" ? 1 : 0;
        for (; i >= start + 4; i -= 3) {
          res = `_${val.slice(i - 3, i)}${res}`;
        }
        return `${val.slice(0, i)}${res}`;
      }
      function checkBounds(buf, offset, byteLength2) {
        validateNumber(offset, "offset");
        if (buf[offset] === void 0 || buf[offset + byteLength2] === void 0) {
          boundsError(offset, buf.length - (byteLength2 + 1));
        }
      }
      function checkIntBI(value, min, max, buf, offset, byteLength2) {
        if (value > max || value < min) {
          const n = typeof min === "bigint" ? "n" : "";
          let range;
          if (byteLength2 > 3) {
            if (min === 0 || min === BigInt(0)) {
              range = `>= 0${n} and < 2${n} ** ${(byteLength2 + 1) * 8}${n}`;
            } else {
              range = `>= -(2${n} ** ${(byteLength2 + 1) * 8 - 1}${n}) and < 2 ** ${(byteLength2 + 1) * 8 - 1}${n}`;
            }
          } else {
            range = `>= ${min}${n} and <= ${max}${n}`;
          }
          throw new errors.ERR_OUT_OF_RANGE("value", range, value);
        }
        checkBounds(buf, offset, byteLength2);
      }
      function validateNumber(value, name) {
        if (typeof value !== "number") {
          throw new errors.ERR_INVALID_ARG_TYPE(name, "number", value);
        }
      }
      function boundsError(value, length, type) {
        if (Math.floor(value) !== value) {
          validateNumber(value, type);
          throw new errors.ERR_OUT_OF_RANGE(type || "offset", "an integer", value);
        }
        if (length < 0) {
          throw new errors.ERR_BUFFER_OUT_OF_BOUNDS();
        }
        throw new errors.ERR_OUT_OF_RANGE(
          type || "offset",
          `>= ${type ? 1 : 0} and <= ${length}`,
          value
        );
      }
      var INVALID_BASE64_RE = /[^+/0-9A-Za-z-_]/g;
      function base64clean(str) {
        str = str.split("=")[0];
        str = str.trim().replace(INVALID_BASE64_RE, "");
        if (str.length < 2) return "";
        while (str.length % 4 !== 0) {
          str = str + "=";
        }
        return str;
      }
      function utf8ToBytes(string, units) {
        units = units || Infinity;
        let codePoint;
        const length = string.length;
        let leadSurrogate = null;
        const bytes = [];
        for (let i = 0; i < length; ++i) {
          codePoint = string.charCodeAt(i);
          if (codePoint > 55295 && codePoint < 57344) {
            if (!leadSurrogate) {
              if (codePoint > 56319) {
                if ((units -= 3) > -1) bytes.push(239, 191, 189);
                continue;
              } else if (i + 1 === length) {
                if ((units -= 3) > -1) bytes.push(239, 191, 189);
                continue;
              }
              leadSurrogate = codePoint;
              continue;
            }
            if (codePoint < 56320) {
              if ((units -= 3) > -1) bytes.push(239, 191, 189);
              leadSurrogate = codePoint;
              continue;
            }
            codePoint = (leadSurrogate - 55296 << 10 | codePoint - 56320) + 65536;
          } else if (leadSurrogate) {
            if ((units -= 3) > -1) bytes.push(239, 191, 189);
          }
          leadSurrogate = null;
          if (codePoint < 128) {
            if ((units -= 1) < 0) break;
            bytes.push(codePoint);
          } else if (codePoint < 2048) {
            if ((units -= 2) < 0) break;
            bytes.push(
              codePoint >> 6 | 192,
              codePoint & 63 | 128
            );
          } else if (codePoint < 65536) {
            if ((units -= 3) < 0) break;
            bytes.push(
              codePoint >> 12 | 224,
              codePoint >> 6 & 63 | 128,
              codePoint & 63 | 128
            );
          } else if (codePoint < 1114112) {
            if ((units -= 4) < 0) break;
            bytes.push(
              codePoint >> 18 | 240,
              codePoint >> 12 & 63 | 128,
              codePoint >> 6 & 63 | 128,
              codePoint & 63 | 128
            );
          } else {
            throw new Error("Invalid code point");
          }
        }
        return bytes;
      }
      function asciiToBytes(str) {
        const byteArray = [];
        for (let i = 0; i < str.length; ++i) {
          byteArray.push(str.charCodeAt(i) & 255);
        }
        return byteArray;
      }
      function utf16leToBytes(str, units) {
        let c, hi, lo;
        const byteArray = [];
        for (let i = 0; i < str.length; ++i) {
          if ((units -= 2) < 0) break;
          c = str.charCodeAt(i);
          hi = c >> 8;
          lo = c % 256;
          byteArray.push(lo);
          byteArray.push(hi);
        }
        return byteArray;
      }
      function base64ToBytes(str) {
        return base64.toByteArray(base64clean(str));
      }
      function blitBuffer(src, dst, offset, length) {
        let i;
        for (i = 0; i < length; ++i) {
          if (i + offset >= dst.length || i >= src.length) break;
          dst[i + offset] = src[i];
        }
        return i;
      }
      function isInstance(obj, type) {
        return obj instanceof type || obj != null && obj.constructor != null && obj.constructor.name != null && obj.constructor.name === type.name;
      }
      function numberIsNaN(obj) {
        return obj !== obj;
      }
      var hexSliceLookupTable = (function() {
        const alphabet = "0123456789abcdef";
        const table = new Array(256);
        for (let i = 0; i < 16; ++i) {
          const i16 = i * 16;
          for (let j = 0; j < 16; ++j) {
            table[i16 + j] = alphabet[i] + alphabet[j];
          }
        }
        return table;
      })();
      function defineBigIntMethod(fn) {
        return typeof BigInt === "undefined" ? BufferBigIntNotDefined : fn;
      }
      function BufferBigIntNotDefined() {
        throw new Error("BigInt not supported");
      }
    }
  });

  // inject.js
  var import_buffer;
  var init_inject = __esm({
    "inject.js"() {
      import_buffer = __toESM(require_buffer());
    }
  });

  // compile-stub:disabled
  var require_disabled = __commonJS({
    "compile-stub:disabled"(exports, module) {
      init_inject();
      module.exports = function() {
        throw Error("Full compound document parsing is not enabled.");
      };
    }
  });

  // node_modules/word-extractor/lib/filters.js
  var require_filters = __commonJS({
    "node_modules/word-extractor/lib/filters.js"(exports, module) {
      init_inject();
      var replaceTable = [];
      replaceTable[2] = "\0";
      replaceTable[5] = "\0";
      replaceTable[7] = "	";
      replaceTable[8] = "\0";
      replaceTable[10] = "\n";
      replaceTable[11] = "\n";
      replaceTable[12] = "\n";
      replaceTable[13] = "\n";
      replaceTable[30] = "\u2011";
      var binaryToUnicodeTable = [];
      binaryToUnicodeTable[130] = "\u201A";
      binaryToUnicodeTable[131] = "\u0192";
      binaryToUnicodeTable[132] = "\u201E";
      binaryToUnicodeTable[133] = "\u2026";
      binaryToUnicodeTable[134] = "\u2020";
      binaryToUnicodeTable[135] = "\u2021";
      binaryToUnicodeTable[136] = "\u02C6";
      binaryToUnicodeTable[137] = "\u2030";
      binaryToUnicodeTable[138] = "\u0160";
      binaryToUnicodeTable[139] = "\u2039";
      binaryToUnicodeTable[140] = "\u0152";
      binaryToUnicodeTable[142] = "\u017D";
      binaryToUnicodeTable[145] = "\u2018";
      binaryToUnicodeTable[146] = "\u2019";
      binaryToUnicodeTable[147] = "\u201C";
      binaryToUnicodeTable[148] = "\u201D";
      binaryToUnicodeTable[149] = "\u2022";
      binaryToUnicodeTable[150] = "\u2013";
      binaryToUnicodeTable[151] = "\u2014";
      binaryToUnicodeTable[152] = "\u02DC";
      binaryToUnicodeTable[153] = "\u2122";
      binaryToUnicodeTable[154] = "\u0161";
      binaryToUnicodeTable[155] = "\u203A";
      binaryToUnicodeTable[156] = "\u0153";
      binaryToUnicodeTable[158] = "\u017E";
      binaryToUnicodeTable[159] = "\u0178";
      module.exports.binaryToUnicode = (string) => {
        return string.replace(/([\x80-\x9f])/g, (match) => binaryToUnicodeTable[match.charCodeAt(0)]);
      };
      module.exports.clean = (string) => {
        string = string.replace(/([\x02\x05\x07\x08\x0a\x0b\x0c\x0d\x1f])/g, (match) => replaceTable[match.charCodeAt(0)]);
        let called = true;
        while (called) {
          called = false;
          string = string.replace(/(?:\x13[^\x13\x14\x15]*\x14?([^\x13\x14\x15]*)\x15)/g, (match, p1) => {
            called = true;
            return p1;
          });
        }
        return string.replace(/[\x00-\x07]/g, "");
      };
      var filterTable = [];
      filterTable[8194] = " ";
      filterTable[8195] = " ";
      filterTable[8210] = "-";
      filterTable[8211] = "-";
      filterTable[8212] = "-";
      filterTable[8216] = "'";
      filterTable[8217] = "'";
      filterTable[8220] = '"';
      filterTable[8221] = '"';
      module.exports.filter = (string) => {
        return string.replace(/[\u2002\u2003\u2012\u2013\u2014\u2018\u2019\u201c\u201d]/g, (match) => filterTable[match.charCodeAt(0)]);
      };
    }
  });

  // node_modules/word-extractor/lib/document.js
  var require_document = __commonJS({
    "node_modules/word-extractor/lib/document.js"(exports, module) {
      init_inject();
      var { filter } = require_filters();
      var Document = class {
        constructor() {
          this._body = "";
          this._footnotes = "";
          this._endnotes = "";
          this._headers = "";
          this._footers = "";
          this._annotations = "";
          this._textboxes = "";
          this._headerTextboxes = "";
        }
        /**
         * Accessor to read the main body part of a Word file
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @returns a string, containing the Word file body
         */
        getBody(options) {
          options = options || {};
          const value = this._body;
          return options.filterUnicode == false ? value : filter(value);
        }
        /**
         * Accessor to read the footnotes part of a Word file
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @returns a string, containing the Word file footnotes
         */
        getFootnotes(options) {
          options = options || {};
          const value = this._footnotes;
          return options.filterUnicode == false ? value : filter(value);
        }
        /**
         * Accessor to read the endnotes part of a Word file
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @returns a string, containing the Word file endnotes
         */
        getEndnotes(options) {
          options = options || {};
          const value = this._endnotes;
          return options.filterUnicode == false ? value : filter(value);
        }
        /**
         * Accessor to read the headers part of a Word file
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @param {boolean} options.includeFooters - if true (the default), returns headers and footers
         *   as a single string
         * @returns a string, containing the Word file headers
         */
        getHeaders(options) {
          options = options || {};
          const value = this._headers + (options.includeFooters == false ? "" : this._footers);
          return options.filterUnicode == false ? value : filter(value);
        }
        /**
         * Accessor to read the footers part of a Word file
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @returns a string, containing the Word file footers
         */
        getFooters(options) {
          options = options || {};
          const value = this._footers;
          return options.filterUnicode == false ? value : filter(value);
        }
        /**
         * Accessor to read the annotations part of a Word file
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @returns a string, containing the Word file annotations
         */
        getAnnotations(options) {
          options = options || {};
          const value = this._annotations;
          return options.filterUnicode == false ? value : filter(value);
        }
        /**
         * Accessor to read the textboxes from a Word file. The text box content is aggregated as a
         * single long string. When both the body and header content exists, they will be separated
         * by a newline.
         * @param {Object} options - options for body data
         * @param {boolean} options.filterUnicode - if true (the default), converts common Unicode quotes
         *   to standard ASCII characters
         * @param {boolean} options.includeHeadersAndFooters - if true (the default), includes text box
         *   content in headers and footers
         * @param {boolean} options.includeBody - if true (the default), includes text box
         *   content in the document body
         * @returns a string, containing the Word file text box content
         */
        getTextboxes(options) {
          options = options || {};
          const segments = [];
          if (options.includeBody != false)
            segments.push(this._textboxes);
          if (options.includeHeadersAndFooters != false)
            segments.push(this._headerTextboxes);
          const value = segments.join("\n");
          return options.filterUnicode == false ? value : filter(value);
        }
      };
      module.exports = Document;
    }
  });

  // node_modules/word-extractor/lib/word-ole-extractor.js
  var require_word_ole_extractor = __commonJS({
    "node_modules/word-extractor/lib/word-ole-extractor.js"(exports, module) {
      init_inject();
      var OleCompoundDoc = require_disabled();
      var Document = require_document();
      var { binaryToUnicode, clean } = require_filters();
      var sprmCFRMarkDel = 0;
      var getPieceIndexByCP = (pieces, position) => {
        for (let i = 0; i < pieces.length; i++) {
          const piece = pieces[i];
          if (position <= piece.endCp) {
            return i;
          }
        }
      };
      var getPieceIndexByFilePos = (pieces, position) => {
        for (let i = 0; i < pieces.length; i++) {
          const piece = pieces[i];
          if (position <= piece.endFilePos) {
            return i;
          }
        }
      };
      function getTextRangeByCP(pieces, start, end) {
        const startPiece = getPieceIndexByCP(pieces, start);
        const endPiece = getPieceIndexByCP(pieces, end);
        const result = [];
        for (let i = startPiece, end1 = endPiece; i <= end1; i++) {
          const piece = pieces[i];
          const xstart = i === startPiece ? start - piece.startCp : 0;
          const xend = i === endPiece ? end - piece.startCp : piece.endCp;
          result.push(piece.text.substring(xstart, xend));
        }
        return result.join("");
      }
      function fillPieceRange(piece, start, end, character) {
        const pieceStart = piece.startCp;
        const pieceEnd = pieceStart + piece.length;
        const original = piece.text;
        if (start < pieceStart) start = pieceStart;
        if (end > pieceEnd) end = pieceEnd;
        const modified = (start == pieceStart ? "" : original.slice(0, start - pieceStart)) + "".padStart(end - start, character) + (end == pieceEnd ? "" : original.slice(end - pieceEnd));
        piece.text = modified;
      }
      function fillPieceRangeByFilePos(piece, start, end, character) {
        const pieceStart = piece.startFilePos;
        const pieceEnd = pieceStart + piece.size;
        const original = piece.text;
        if (start < pieceStart) start = pieceStart;
        if (end > pieceEnd) end = pieceEnd;
        const modified = (start == pieceStart ? "" : original.slice(0, (start - pieceStart) / piece.bpc)) + "".padStart((end - start) / piece.bpc, character) + (end == pieceEnd ? "" : original.slice((end - pieceEnd) / piece.bpc));
        piece.text = modified;
      }
      function replaceSelectedRange(pieces, start, end, character) {
        const startPiece = getPieceIndexByCP(pieces, start);
        const endPiece = getPieceIndexByCP(pieces, end);
        for (let i = startPiece, end1 = endPiece; i <= end1; i++) {
          const piece = pieces[i];
          fillPieceRange(piece, start, end, character);
        }
      }
      function replaceSelectedRangeByFilePos(pieces, start, end, character) {
        const startPiece = getPieceIndexByFilePos(pieces, start);
        const endPiece = getPieceIndexByFilePos(pieces, end);
        for (let i = startPiece, end1 = endPiece; i <= end1; i++) {
          const piece = pieces[i];
          fillPieceRangeByFilePos(piece, start, end, character);
        }
      }
      function markDeletedRange(pieces, start, end) {
        replaceSelectedRangeByFilePos(pieces, start, end, "\0");
      }
      var processSprms = (buffer, offset, handler) => {
        while (offset < buffer.length - 1) {
          const sprm = buffer.readUInt16LE(offset);
          const ispmd = sprm & 31;
          const fspec = sprm >> 9 & 1;
          const sgc = sprm >> 10 & 7;
          const spra = sprm >> 13 & 7;
          offset += 2;
          handler(buffer, offset, sprm, ispmd, fspec, sgc, spra);
          if (spra === 0) {
            offset += 1;
            continue;
          } else if (spra === 1) {
            offset += 1;
            continue;
          } else if (spra === 2) {
            offset += 2;
            continue;
          } else if (spra === 3) {
            offset += 4;
            continue;
          } else if (spra === 4 || spra === 5) {
            offset += 2;
            continue;
          } else if (spra === 6) {
            offset += buffer.readUInt8(offset) + 1;
            continue;
          } else if (spra === 7) {
            offset += 3;
            continue;
          } else {
            throw new Error("Unparsed sprm");
          }
        }
      };
      var WordOleExtractor = class {
        constructor() {
          this._pieces = [];
          this._bookmarks = {};
          this._boundaries = {};
          this._taggedHeaders = [];
        }
        /**
         * The main extraction method. This creates an OLE compound document
         * interface, then opens up a stream and extracts out the main
         * stream.
         * @param {*} reader
         */
        extract(reader) {
          const document = new OleCompoundDoc(reader);
          return document.read().then(
            () => this.documentStream(document, "WordDocument").then((stream) => this.streamBuffer(stream)).then((buffer) => this.extractWordDocument(document, buffer))
          );
        }
        /**
         * Builds and returns a {@link Document} object corresponding to the text
         * in the original document. This involves reading and retrieving the text
         * ranges corresponding to the primary document parts. The text segments are
         * read from the extracted table of text pieces.
         * @returns a {@link Document} object
         */
        buildDocument() {
          const document = new Document();
          const pieces = this._pieces;
          let start = 0;
          document._body = clean(getTextRangeByCP(pieces, start, start + this._boundaries.ccpText));
          start += this._boundaries.ccpText;
          if (this._boundaries.ccpFtn) {
            document._footnotes = clean(getTextRangeByCP(pieces, start, start + this._boundaries.ccpFtn - 1));
            start += this._boundaries.ccpFtn;
          }
          if (this._boundaries.ccpHdd) {
            document._headers = clean(this._taggedHeaders.filter((s) => s.type === "headers").map((s) => s.text).join(""));
            document._footers = clean(this._taggedHeaders.filter((s) => s.type === "footers").map((s) => s.text).join(""));
            start += this._boundaries.ccpHdd;
          }
          if (this._boundaries.ccpAtn) {
            document._annotations = clean(getTextRangeByCP(pieces, start, start + this._boundaries.ccpAtn - 1));
            start += this._boundaries.ccpAtn;
          }
          if (this._boundaries.ccpEdn) {
            document._endnotes = clean(getTextRangeByCP(pieces, start, start + this._boundaries.ccpEdn - 1));
            start += this._boundaries.ccpEdn;
          }
          if (this._boundaries.ccpTxbx) {
            document._textboxes = clean(getTextRangeByCP(pieces, start, start + this._boundaries.ccpTxbx - 1));
            start += this._boundaries.ccpTxbx;
          }
          if (this._boundaries.ccpHdrTxbx) {
            document._headerTextboxes = clean(getTextRangeByCP(pieces, start, start + this._boundaries.ccpHdrTxbx - 1));
            start += this._boundaries.ccpHdrTxbx;
          }
          return document;
        }
        /**
         * Main logic top level function for unpacking a Word document
         * @param {*} document the OLE document
         * @param {*} buffer a buffer
         * @returns a Promise which resolves to a {@link Document}
         */
        extractWordDocument(document, buffer) {
          const magic = buffer.readUInt16LE(0);
          if (magic !== 42476) {
            return Promise.reject(new Error(`This does not seem to be a Word document: Invalid magic number: ${magic.toString(16)}`));
          }
          const flags = buffer.readUInt16LE(10);
          const streamName = (flags & 512) !== 0 ? "1Table" : "0Table";
          return this.documentStream(document, streamName).then((stream) => this.streamBuffer(stream)).then((streamBuffer) => {
            this._boundaries.fcMin = buffer.readUInt32LE(24);
            this._boundaries.ccpText = buffer.readUInt32LE(76);
            this._boundaries.ccpFtn = buffer.readUInt32LE(80);
            this._boundaries.ccpHdd = buffer.readUInt32LE(84);
            this._boundaries.ccpAtn = buffer.readUInt32LE(92);
            this._boundaries.ccpEdn = buffer.readUInt32LE(96);
            this._boundaries.ccpTxbx = buffer.readUInt32LE(100);
            this._boundaries.ccpHdrTxbx = buffer.readUInt32LE(104);
            this.writeBookmarks(buffer, streamBuffer);
            this.writePieces(buffer, streamBuffer);
            this.writeCharacterProperties(buffer, streamBuffer);
            this.writeParagraphProperties(buffer, streamBuffer);
            this.normalizeHeaders(buffer, streamBuffer);
            return this.buildDocument();
          });
        }
        /**
         * Returns a promise that resolves to the named stream.
         * @param {*} document
         * @param {*} streamName
         * @returns a promise that resolves to the named stream
         */
        documentStream(document, streamName) {
          return Promise.resolve(document.stream(streamName));
        }
        /**
         * Returns a promise that resolves to a Buffer containing the contents of
         * the given stream.
         * @param {*} stream
         * @returns a promise that resolves to the sream contents
         */
        streamBuffer(stream) {
          return new Promise((resolve, reject) => {
            const chunks = [];
            stream.on("data", (chunk) => chunks.push(chunk));
            stream.on("error", (error) => reject(error));
            stream.on("end", () => resolve(import_buffer.Buffer.concat(chunks)));
            return stream;
          });
        }
        writeFields(buffer, tableBuffer, result) {
          const fcPlcffldMom = buffer.readInt32LE(282);
          const lcbPlcffldMom = buffer.readUInt32LE(286);
          if (lcbPlcffldMom == 0) {
            return;
          }
          const fieldCount = (lcbPlcffldMom - 4) / 6;
          const dataOffset = (fieldCount + 1) * 4;
          const plcffldMom = tableBuffer.slice(fcPlcffldMom, fcPlcffldMom + lcbPlcffldMom);
          for (let i = 0; i < fieldCount; i++) {
            const cp = plcffldMom.readUInt32LE(i * 4);
            const fld = plcffldMom.readUInt16LE(dataOffset + i * 2);
            const byte1 = fld & 255;
            const byte2 = fld >> 8;
            if ((byte1 & 31) == 19) {
            } else {
            }
          }
        }
        /**
         * Extracts and stores the document bookmarks into a local field.
         * @param {*} buffer
         * @param {*} tableBuffer
         */
        writeBookmarks(buffer, tableBuffer) {
          const fcSttbfBkmk = buffer.readUInt32LE(322);
          const lcbSttbfBkmk = buffer.readUInt32LE(326);
          const fcPlcfBkf = buffer.readUInt32LE(330);
          const lcbPlcfBkf = buffer.readUInt32LE(334);
          const fcPlcfBkl = buffer.readUInt32LE(338);
          const lcbPlcfBkl = buffer.readUInt32LE(342);
          if (lcbSttbfBkmk === 0) {
            return;
          }
          const sttbfBkmk = tableBuffer.slice(fcSttbfBkmk, fcSttbfBkmk + lcbSttbfBkmk);
          const plcfBkf = tableBuffer.slice(fcPlcfBkf, fcPlcfBkf + lcbPlcfBkf);
          const plcfBkl = tableBuffer.slice(fcPlcfBkl, fcPlcfBkl + lcbPlcfBkl);
          const fcExtend = sttbfBkmk.readUInt16LE(0);
          const cData = sttbfBkmk.readUInt16LE(2);
          const cbExtra = sttbfBkmk.readUInt16LE(4);
          if (fcExtend !== 65535) {
            throw new Error("Internal error: unexpected single-byte bookmark data");
          }
          let offset = 6;
          const index = 0;
          while (offset < lcbSttbfBkmk) {
            let length = sttbfBkmk.readUInt16LE(offset);
            length = length * 2;
            const segment = sttbfBkmk.slice(offset + 2, offset + 2 + length);
            const cpStart = plcfBkf.readUInt32LE(index * 4);
            const cpEnd = plcfBkl.readUInt32LE(index * 4);
            this._bookmarks[segment] = { start: cpStart, end: cpEnd };
            offset = offset + length + 2;
          }
        }
        /**
         * Extracts and stores the document text pieces into a local field. This is
         * probably the most crucial part of text extraction, as it is where we
         * get text corresponding to character positions. These may be stored in a
         * different order in the file compared to the order we want them.
         *
         * @param {*} buffer
         * @param {*} tableBuffer
         */
        writePieces(buffer, tableBuffer) {
          let flag;
          let pos = buffer.readUInt32LE(418);
          while (true) {
            flag = tableBuffer.readUInt8(pos);
            if (flag !== 1) {
              break;
            }
            pos = pos + 1;
            const skip = tableBuffer.readUInt16LE(pos);
            pos = pos + 2 + skip;
          }
          flag = tableBuffer.readUInt8(pos);
          pos = pos + 1;
          if (flag !== 2) {
            throw new Error("Internal error: ccorrupted Word file");
          }
          const pieceTableSize = tableBuffer.readUInt32LE(pos);
          pos = pos + 4;
          const pieces = (pieceTableSize - 4) / 12;
          let startCp = 0;
          let startStream = 0;
          for (let x = 0, end = pieces - 1; x <= end; x++) {
            const offset = pos + (pieces + 1) * 4 + x * 8 + 2;
            let startFilePos = tableBuffer.readUInt32LE(offset);
            let unicode = false;
            if ((startFilePos & 1073741824) === 0) {
              unicode = true;
            } else {
              startFilePos = startFilePos & ~1073741824;
              startFilePos = Math.floor(startFilePos / 2);
            }
            const lStart = tableBuffer.readUInt32LE(pos + x * 4);
            const lEnd = tableBuffer.readUInt32LE(pos + (x + 1) * 4);
            const totLength = lEnd - lStart;
            const piece = {
              startCp,
              startStream,
              totLength,
              startFilePos,
              unicode,
              bpc: unicode ? 2 : 1
            };
            piece.size = piece.bpc * (lEnd - lStart);
            const textBuffer = buffer.slice(startFilePos, startFilePos + piece.size);
            if (unicode) {
              piece.text = textBuffer.toString("ucs2");
            } else {
              piece.text = binaryToUnicode(textBuffer.toString("binary"));
            }
            piece.length = piece.text.length;
            piece.endCp = piece.startCp + piece.length;
            piece.endStream = piece.startStream + piece.size;
            piece.endFilePos = piece.startFilePos + piece.size;
            startCp = piece.endCp;
            startStream = piece.endStream;
            this._pieces.push(piece);
          }
        }
        /**
         * Processes the headers and footers. The main logic here is that we might have a mix
         * of "real" and "pseudo" headers. For example, a footnote generates some footnote
         * separator footer elements, which, unless they contain something interesting, we
         * can dispense with. In fact, we want to dispense with anything which is made up of
         * whitespace and control characters, in general. This means locating the segments of
         * text in the extracted pieces, and conditionally replacing them with nulls.
         *
         * @param {*} buffer
         * @param {*} tableBuffer
         */
        normalizeHeaders(buffer, tableBuffer) {
          const pieces = this._pieces;
          const fcPlcfhdd = buffer.readUInt32LE(242);
          const lcbPlcfhdd = buffer.readUInt32LE(246);
          if (lcbPlcfhdd < 8) {
            return;
          }
          const offset = this._boundaries.ccpText + this._boundaries.ccpFtn;
          const ccpHdd = this._boundaries.ccpHdd;
          const plcHdd = tableBuffer.slice(fcPlcfhdd, fcPlcfhdd + lcbPlcfhdd);
          const plcHddCount = lcbPlcfhdd / 4;
          let start = offset + plcHdd.readUInt32LE(0);
          for (let i = 1; i < plcHddCount; i++) {
            let end = offset + plcHdd.readUInt32LE(i * 4);
            if (end > offset + ccpHdd) {
              end = offset + ccpHdd;
            }
            const string = getTextRangeByCP(pieces, start, end);
            const story = i - 1;
            if ([0, 1, 2].includes(story)) {
              this._taggedHeaders.push({ type: "footnoteSeparators", text: string });
            } else if ([3, 4, 5].includes(story)) {
              this._taggedHeaders.push({ type: "endSeparators", text: string });
            } else if ([0, 1, 4].includes(story % 6)) {
              this._taggedHeaders.push({ type: "headers", text: string });
            } else if ([2, 3, 5].includes(story % 6)) {
              this._taggedHeaders.push({ type: "footers", text: string });
            }
            if (!/[^\r\n\u0002-\u0008]/.test(string)) {
              replaceSelectedRange(pieces, start, end, "\0");
            } else {
              replaceSelectedRange(pieces, end - 1, end, "\0");
            }
            start = end;
          }
        }
        writeParagraphProperties(buffer, tableBuffer) {
          const pieces = this._pieces;
          const fcPlcfbtePapx = buffer.readUInt32LE(258);
          const lcbPlcfbtePapx = buffer.readUInt32LE(262);
          const plcBtePapxCount = (lcbPlcfbtePapx - 4) / 8;
          const dataOffset = (plcBtePapxCount + 1) * 4;
          const plcBtePapx = tableBuffer.slice(fcPlcfbtePapx, fcPlcfbtePapx + lcbPlcfbtePapx);
          for (let i = 0; i < plcBtePapxCount; i++) {
            const cp = plcBtePapx.readUInt32LE(i * 4);
            const papxFkpBlock = plcBtePapx.readUInt32LE(dataOffset + i * 4);
            const papxFkpBlockBuffer = buffer.slice(papxFkpBlock * 512, (papxFkpBlock + 1) * 512);
            const crun = papxFkpBlockBuffer.readUInt8(511);
            for (let j = 0; j < crun; j++) {
              const rgfc = papxFkpBlockBuffer.readUInt32LE(j * 4);
              const rgfcNext = papxFkpBlockBuffer.readUInt32LE((j + 1) * 4);
              const cbLocation = (crun + 1) * 4 + j * 13;
              const cbIndex = papxFkpBlockBuffer.readUInt8(cbLocation) * 2;
              const cb = papxFkpBlockBuffer.readUInt8(cbIndex);
              let grpPrlAndIstd = null;
              if (cb !== 0) {
                grpPrlAndIstd = papxFkpBlockBuffer.slice(cbIndex + 1, cbIndex + 1 + 2 * cb - 1);
              } else {
                const cb2 = papxFkpBlockBuffer.readUInt8(cbIndex + 1);
                grpPrlAndIstd = papxFkpBlockBuffer.slice(cbIndex + 2, cbIndex + 2 + 2 * cb2);
              }
              const istd = grpPrlAndIstd.readUInt16LE(0);
              processSprms(grpPrlAndIstd, 2, (buffer2, offset, sprm, ispmd, fspec, sgc, spra) => {
                if (sprm === 9239) {
                  replaceSelectedRangeByFilePos(pieces, rgfc, rgfcNext, "\n");
                }
              });
            }
          }
        }
        writeCharacterProperties(buffer, tableBuffer) {
          const pieces = this._pieces;
          const fcPlcfbteChpx = buffer.readUInt32LE(250);
          const lcbPlcfbteChpx = buffer.readUInt32LE(254);
          const plcBteChpxCount = (lcbPlcfbteChpx - 4) / 8;
          const dataOffset = (plcBteChpxCount + 1) * 4;
          const plcBteChpx = tableBuffer.slice(fcPlcfbteChpx, fcPlcfbteChpx + lcbPlcfbteChpx);
          let lastDeletionEnd = null;
          for (let i = 0; i < plcBteChpxCount; i++) {
            const cp = plcBteChpx.readUInt32LE(i * 4);
            const chpxFkpBlock = plcBteChpx.readUInt32LE(dataOffset + i * 4);
            const chpxFkpBlockBuffer = buffer.slice(chpxFkpBlock * 512, (chpxFkpBlock + 1) * 512);
            const crun = chpxFkpBlockBuffer.readUInt8(511);
            for (let j = 0; j < crun; j++) {
              const rgfc = chpxFkpBlockBuffer.readUInt32LE(j * 4);
              const rgfcNext = chpxFkpBlockBuffer.readUInt32LE((j + 1) * 4);
              const rgb = chpxFkpBlockBuffer.readUInt8((crun + 1) * 4 + j);
              if (rgb == 0) {
                continue;
              }
              const chpxOffset = rgb * 2;
              const cb = chpxFkpBlockBuffer.readUInt8(chpxOffset);
              const grpprl = chpxFkpBlockBuffer.slice(chpxOffset + 1, chpxOffset + 1 + cb);
              processSprms(grpprl, 0, (buffer2, offset, sprm, ispmd) => {
                if (ispmd === sprmCFRMarkDel) {
                  if ((buffer2[offset] & 1) != 1) {
                    return;
                  }
                  if (lastDeletionEnd === rgfc) {
                    markDeletedRange(pieces, lastDeletionEnd, rgfcNext);
                  } else {
                    markDeletedRange(pieces, rgfc, rgfcNext);
                  }
                  lastDeletionEnd = rgfcNext;
                }
              });
            }
          }
        }
      };
      module.exports = WordOleExtractor;
    }
  });

  // entry.js
  init_inject();
  var import_buffer2 = __toESM(require_buffer());
  var import_word_ole_extractor = __toESM(require_word_ole_extractor());

  // read-ole.js
  init_inject();
  var ENDOFCHAIN = -2;
  var bad = () => Error("This is not a supported legacy Word compound document.");
  function wordStreams(bytes) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 512 || d.getUint32(0) !== 3503231456 || d.getUint32(4) !== 2712738529 || d.getUint16(28, true) !== 65534) throw bad();
    const version = d.getUint16(26, true), shift = d.getUint16(30, true);
    if ((version !== 3 || shift !== 9) && (version !== 4 || shift !== 12)) throw bad();
    const stride = 1 << shift;
    if (d.getUint16(32, true) !== 6 || d.getUint32(56, true) !== 4096 || bytes.length % stride) throw bad();
    const n = bytes.length / stride - 1, fatCount = d.getInt32(44, true), difatCount = d.getInt32(72, true), miniCount = d.getInt32(64, true);
    if (n < 3 || fatCount < 1 || fatCount > n || difatCount < 0 || difatCount > 128 || miniCount < 0 || miniCount > n) throw bad();
    const sector = (i) => {
      if (!Number.isInteger(i) || i < 0 || i >= n) throw bad();
      return (i + 1) * stride;
    };
    const fatIds = [], specified = /* @__PURE__ */ new Set(), difatSeen = /* @__PURE__ */ new Set();
    function add(id) {
      sector(id);
      if (specified.has(id) || difatSeen.has(id)) throw bad();
      specified.add(id);
      fatIds.push(id);
    }
    for (let i = 0; i < Math.min(fatCount, 109); i++) add(d.getInt32(76 + i * 4, true));
    let did = d.getInt32(68, true);
    for (let i = 0; i < difatCount; i++) {
      if (difatSeen.has(did) || specified.has(did)) throw bad();
      const p = sector(did);
      difatSeen.add(did);
      for (let j = 0; j < stride - 4 && fatIds.length < fatCount; j += 4) add(d.getInt32(p + j, true));
      did = d.getInt32(p + stride - 4, true);
    }
    if (fatIds.length !== fatCount || difatCount && did !== ENDOFCHAIN || fatIds.length * (stride / 4) < n) throw bad();
    const fat = (i) => d.getInt32(sector(fatIds[Math.floor(i / (stride / 4))]) + i % (stride / 4) * 4, true);
    function readChain(start, unit, readNext, getBytes, limit, expected) {
      if (expected === 0) return new Uint8Array();
      const ids = [], seen = /* @__PURE__ */ new Set();
      let id = start;
      while (id !== ENDOFCHAIN) {
        if (!Number.isInteger(id) || id < 0 || id >= limit || seen.has(id) || ids.length >= Math.ceil((expected ?? 1024 * 1024) / unit)) throw bad();
        seen.add(id);
        ids.push(id);
        id = readNext(id);
      }
      if (expected !== void 0 && ids.length !== Math.ceil(expected / unit)) throw bad();
      const dst = new Uint8Array(expected ?? ids.length * unit);
      for (const [i, s] of ids.entries()) dst.set(getBytes(s).subarray(0, Math.min(unit, dst.length - i * unit)), i * unit);
      return dst;
    }
    function normal(start, expected) {
      return readChain(start, stride, fat, (id) => {
        const p = sector(id);
        return bytes.subarray(p, p + stride);
      }, n, expected);
    }
    const dir = normal(d.getInt32(48, true));
    if (dir.length < 128) throw bad();
    const dd = new DataView(dir.buffer), count = dir.length / 128;
    function description(i) {
      if (!Number.isInteger(i) || i < 0 || i >= count) throw bad();
      const p = i * 128;
      const type = dd.getUint8(p + 66), len = dd.getUint16(p + 64, true);
      if (i === 0 ? type !== 5 : ![1, 2].includes(type) || !len || len > 64 || len % 2 || dd.getUint16(p + len - 2, true) !== 0) throw bad();
      const name = i === 0 ? "" : new TextDecoder("utf-16le", { fatal: true }).decode(dir.subarray(p, p + len - 2));
      const size = dd.getUint32(p + 120, true);
      if (dd.getUint32(p + 124, true) !== 0 || size > bytes.length) throw bad();
      return { name, type, size, start: dd.getInt32(p + 116, true), left: dd.getInt32(p + 68, true), right: dd.getInt32(p + 72, true), child: dd.getInt32(p + 76, true) };
    }
    const root = description(0);
    if (root.type !== 5) throw bad();
    const todo = [root.child], visited = /* @__PURE__ */ new Set(), picks = /* @__PURE__ */ new Map(), wanted = /* @__PURE__ */ new Set(["worddocument", "0table", "1table"]);
    while (todo.length) {
      const i = todo.pop();
      if (i === -1) continue;
      if (visited.has(i) || visited.size > 4096) throw bad();
      visited.add(i);
      const e = description(i);
      todo.push(e.left, e.right);
      const key = e.name.toLowerCase();
      if (wanted.has(key)) {
        if (e.type !== 2 || picks.has(key)) throw bad();
        picks.set(key, e);
      }
    }
    let miniFat, miniStream;
    function stream(name) {
      const e = picks.get(name.toLowerCase());
      if (!e || !e.size) throw bad();
      if (e.size >= 4096) return normal(e.start, e.size);
      if (!miniCount || !root.size) throw bad();
      if (!miniFat) {
        const mf = normal(d.getInt32(60, true), miniCount * stride);
        miniFat = new DataView(mf.buffer);
        miniStream = normal(root.start, root.size);
      }
      return readChain(e.start, 64, (i) => miniFat.getInt32(i * 4, true), (i) => miniStream.subarray(i * 64, (i + 1) * 64), Math.min(miniFat.byteLength / 4, Math.floor(miniStream.length / 64)), e.size);
    }
    return stream;
  }

  // entry.js
  var bad2 = () => Error("This file does not contain a supported Word 97\u20132003 text layout.");
  function validate(w, t, bodyLength) {
    const fc = w.readUInt32LE(418), lcb = w.readUInt32LE(422), end = fc + lcb;
    if (lcb < 9 || end > t.length) throw bad2();
    let p = fc;
    while (p + 3 <= end && t[p] === 1) p += 3 + t.readUInt16LE(p + 1);
    if (p + 5 > end || t[p] !== 2) throw bad2();
    const plen = t.readUInt32LE(p + 1), count = (plen - 4) / 12, base = p + 5;
    if (!Number.isInteger(count) || count < 1 || count > 1e4 || base + plen !== end || t.readUInt32LE(base) !== 0) throw bad2();
    let last = 0;
    for (let i = 0; i < count; i++) {
      const next = t.readUInt32LE(base + 4 * (i + 1)), raw = t.readUInt32LE(base + 4 * (count + 1) + 8 * i + 2);
      const compact = !!(raw & 1073741824), at = compact ? (raw & 1073741823) / 2 : raw;
      if (raw >= 2147483648 || !Number.isInteger(at) || next < last || next > 4e6 || at + (next - last) * (compact ? 1 : 2) > w.length) throw bad2();
      last = next;
    }
    if (bodyLength < 1 || bodyLength > last) throw bad2();
    const fcChp = w.readUInt32LE(250), chp = w.readUInt32LE(254);
    if (chp && (chp < 4 || (chp - 4) % 8 || chp > 64004 || fcChp + chp > t.length)) throw bad2();
  }
  function normalize(parts) {
    let fieldDepth = 0, hidden = 0;
    const stack = [], out = [];
    for (const text of parts) {
      let line = "";
      for (const c of text) {
        if (c === "") {
          fieldDepth++;
          hidden++;
          stack.push(false);
          continue;
        }
        if (c === "") {
          if (fieldDepth && !stack[fieldDepth - 1]) {
            stack[fieldDepth - 1] = true;
            hidden--;
          }
          continue;
        }
        if (c === "") {
          if (fieldDepth) {
            if (!stack.pop()) hidden--;
            fieldDepth--;
          }
          continue;
        }
        if (hidden) continue;
        if (c === "\r" || c === "\v" || c === "\f" || c === "\n") line += "\n";
        else if (c === "\x07" || c === "	") line += "	";
        else if (c === "") line += "-";
        else if (c >= " " && c !== "\x7F") line += c;
      }
      out.push(line);
    }
    return out.join("").replace(/\t+(?=\n)/g, "").trim();
  }
  function run(bytes) {
    const streams = wordStreams(bytes), w = import_buffer2.Buffer.from(streams("WordDocument"));
    if (w.length < 426 || w.readUInt16LE(0) !== 42476 || w.readUInt16LE(2) < 193 || w.readUInt16LE(2) > 274) throw bad2();
    const flags = w.readUInt16LE(10);
    if (flags & 33024) throw Error("Password-protected Word files are not supported.");
    const t = import_buffer2.Buffer.from(streams(flags & 512 ? "1Table" : "0Table")), len = w.readUInt32LE(76);
    validate(w, t, len);
    const word = new import_word_ole_extractor.default();
    word.writePieces(w, t);
    word.writeCharacterProperties(w, t);
    const parts = [];
    for (const p of word._pieces) {
      if (p.startCp >= len) break;
      parts.push(p.text.slice(0, len - p.startCp));
    }
    const text = normalize(parts);
    if (!text) throw Error("No readable body text found in this Word file.");
    return text + "\n";
  }
  self.onmessage = (e) => {
    try {
      const b = e.data;
      if (!(b instanceof ArrayBuffer) || b.byteLength > 16 * 1024 * 1024) throw bad2();
      self.postMessage({ text: run(new Uint8Array(b)) });
    } catch (err) {
      self.postMessage({ error: err instanceof RangeError ? "This Word file contains invalid text data." : String(err.message || "Could not read this Word file.") });
    }
  };
})();
