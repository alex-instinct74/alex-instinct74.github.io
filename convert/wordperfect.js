// WordPerfect 5.x and 6+ (.wpd) body text. Format constants and character maps follow libwpd (MPL 2.0 / LGPL 2.1+).
(function(){
const TABLES={multinationalWP6:'300 b7 303 302 335 338 301 308 304 313 315 2bc 326 315 b0 307 30b 327 328 30c 337 305 306 df 138 6a c1 e1 c2 e2 c4 e4 c0 e0 c5 e5 c6 e6 c7 e7 c9 e9 ca ea cb eb c8 e8 cd ed ce ee cf ef cc ec d1 f1 d3 f3 d4 f4 d6 f6 d2 f2 da fa db fb dc fc d9 f9 178 ff c3 e3 110 111 d8 f8 d5 f5 dd fd d0 f0 de fe 102 103 100 101 104 105 106 107 10c 10d 108 109 10a 10b 10e 10f 11a 11b 116 117 112 113 118 119 1f4 1f5 11e 11f 1e6 1e7 122 123 11c 11d 120 121 124 125 126 127 130 69 12a 12b 12e 12f 128 129 132 133 134 135 136 137 139 13a 13d 13e 13b 13c 13f 140 141 142 143 144 0 149 147 148 145 146 150 151 14c 14d 152 153 154 155 158 159 156 157 15a 15b 160 161 15e 15f 15c 15d 164 165 162 163 166 167 16c 16d 170 171 16a 16b 172 173 16e 16f 168 169 174 175 176 177 179 17a 17d 17e 17b 17c 14a 14b 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1ef2 1ef3 10e 10f 1a0 1a1 1af 1b0 114 115 12c 12d 49 131 14e 14f',boxdrawingWP6:'2591 2592 2593 2588 258c 2580 2590 2584 2500 2502 250c 2510 2518 2514 251c 252c 2524 2534 253c 2550 2551 2554 2557 255d 255a 2560 2566 2563 2569 256c 2552 2555 255b 2558 2553 2556 255c 2559 255e 2565 2561 2568 255f 2564 2562 2567 256b 256a 2574 2575 2576 2577 2578 2579 257a 257b 257c 257e 257d 257f 251f 2522 251e 2521 252e 2532 252d 2531 2527 2526 252a 2529 2536 253a 2535 2539 2541 2546 253e 2540 2544 254a 253d 2545 2548 2543 2549 2547',typographicWP6:'25cf 25cb 25a0 2022 2a b6 a7 a1 bf ab bb a3 a5 20a7 192 aa ba bd bc a2 b2 207f ae a9 a4 be b3 201b 2019 2018 201f 201d 201c 2013 2014 2039 203a 25cb 25a1 2020 2021 2122 2120 211e 25cf 25e6 25a0 25aa 25a1 25ab 2012 fb00 fb03 fb04 fb01 fb02 2026 24 20a3 20a2 20a0 20a4 201a 201e 2153 2154 215b 215c 215d 215e 24c2 24c5 20ac 2105 2106 2030 2116 2014 b9 2409 240c 240d 240a 2424 240b 267c 20a9 20a6 20a8 20 20 20 20 20 20 20 20 20 20 20 1d11e 1d122',iconicWP6:'2661 2662 2667 2664 2642 2640 263c 263a 263b 266a 266c 25ac 2302 203c 221a 21a8 2310 2319 25d8 25d9 21b5 2104 261c 23b5 2610 2612 2639 266f 266d 266e 260e 231a 231b 2701 2702 2703 2704 260e 2706 2707 2708 2709 261b 261e 270c 270d 270e 270f 2710 2711 2712 2713 2714 2715 2716 2717 2718 2719 271a 271b 271c 271d 271e 271f 2720 2721 2722 2723 2724 2725 2726 2727 2605 2606 272a 272b 272c 272d 272e 272f 2730 2731 2732 2733 2734 2735 2736 2737 2738 2739 273a 273b 273c 273d 273e 273f 2740 2741 2742 2743 2744 2745 2746 2747 2748 2749 274a 274b 25cf 274d 25a0 274f 2750 2751 2752 25b2 25bc 25c6 2756 25d7 2758 2759 275a 275b 275c 275d 275e 2036 2033 20 20 20 20 2329 232a 5b 5d 20 20 20 20 20 20 20 2190 20 20 20 20 20 21e8 21e6 2794 20 20 20 20 20 25d6 20 20 2761 2762 2763 2764 2765 2766 2767 2663 2666 2665 2660 2780 2781 2782 2783 2784 2785 2786 2787 2788 2789 2776 2777 2778 2779 277a 277b 277c 277d 277e 277f 2780 2781 2782 2783 2784 2785 2786 2787 2788 2789 278a 278b 278c 278d 278e 278f 2790 2791 2792 2793 2794 2192 2194 2195 2798 2799 279a 279b 279c 279d 279e 279f 27a0 27a1 27a2 27a3 27a4 27a5 27a6 27a7 27a8 27a9 27aa 27ab 27ac 27ad 27ae 27af 20 27b1 27b2 27b3 27b4 27b5 27b6 27b7 27b8 27b9 27ba 27bb 27bc 27bd 27be',mathWP6:'2212 b1 2264 2265 221d 2f 2215 2216 f7 2223 27e8 27e9 223c 2248 2261 2208 2229 2225 2211 221e ac 2192 2190 2191 2193 2194 2195 25b8 25c2 25b4 25be 22c5 b7 2218 2219 212b b0 b5 203e d7 222b 220f 2213 2207 2202 2032 2033 2192 212f 2113 210f 2111 211c 2118 21c4 21c6 21d2 21d0 21d1 21d3 21d4 21d5 2197 2198 2196 2199 222a 2282 2283 2286 2287 220d 2205 2308 2309 230a 230b 226a 226b 2220 2297 2295 2296 2a38 2299 2227 2228 22bb 22a4 22a5 2312 22a2 22a3 25a1 25a0 25ca 25c6 27e6 27e7 2260 2262 2235 2234 2237 222e 2112 212d 2128 2118 20dd 29cb 25c7 22c6 2034 2210 2243 2245 227a 227c 227b 227d 2203 2200 22d8 22d9 228e 228a 228b 2293 2294 228f 2291 22e4 2290 2292 22e5 25b3 25bd 25c3 25b9 22c8 2323 2322 25ef 219d 21a9 21aa 21a3 21bc 21bd 21c0 21c1 21cc 21cb 21bf 21be 21c3 21c2 21c9 21c7 22d3 22d2 22d0 22d1 229a 229b 229d 2127 2221 2222 25c3 25b9 25b5 25bf 2214 2250 2252 2253 224e 224d 22a8 2258 226c 285 2605 226e 2270 226f 2271 2241 2244 2247 2249 2280 22e0 2281 22e1 2284 2285 2288 2289 20 20 22e2 22e3 2226 2224 226d 2204 2209 2247 2130 2131 2102 20 2115 211d 225f 22be 220b 22ef 2026 22ee 22f1 20 20e1 2b 2d 3d 2a 2032 2033 2034 210b 2118 2272 2273 20',mathextWP6:'2320 2321 23a5 23bd 221a 20 2211 220f 2210 222b 222e 20 20 20 20 20 20 20 20 20 20 20 20 20 20 23a7 23a8 23a9 23aa 20 20 20 20 23ab 23ac 23ad 23aa 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 222a 222b 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 239b 239d 239c 20 20 20 20 239e 23a8 239f 20 20 20 20 23a1 23a3 23a2 20 20aa 20 20 23a4 23a6 23a5 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 22c3 22c2 228e 2a04 2294 2a06 2227 22c0 2228 22c1 2297 2a02 2295 2a01 2299 2a00 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 20 229d 20 2238 20 27e6 20 20 20 20 20 20 27e7 20 20 20 20 20 20 20 20 21bc 21bd 20 296c 296d 296a 296b 20 21c9 21c7 20 20 20 20 20 20 21be 21bf 21c3 21c2 20 2293 2a05 23a1 20 20 20 20 20',greekWP6:'391 3b1 392 3b2 392 3d0 393 3b3 394 3b4 395 3b5 396 3b6 397 3b7 398 3b8 399 3b9 39a 3ba 39b 3bb 39c 3bc 39d 3bd 39e 3be 39f 3bf 3a0 3c0 3a1 3c1 3a3 3c3 3a3 3c2 3a4 3c4 3a5 3c5 3a6 3c6 3a7 3c7 3a8 3c8 3a9 3c9 386 3ac 388 3ad 389 3ae 38a 3af 3aa 3ca 38c 3cc 38e 3cd 3ab 3cb 38f 3ce 3b5 3d1 3f0 3d6 3f1 3c2 3d2 3d5 3c9 37e 387 374 375 384 a8 385 1fed 1fef 1fc0 1fbd 1ffe 37a 1fce 1fde 1fcd 1fdd 1fcf 1fdf 384 1fef 1fc0 1fbd 1ffe 1fce 1fde 1fcd 1fdd 1fcf 1fdf 1f70 1fb6 1fb3 1fb4 1fb2 1fb7 1f00 1f04 1f02 1f06 1f80 1f84 1f82 1f86 1f01 1f05 1f03 1f07 1f81 1f85 1f83 1f87 1f72 1f10 1f14 1f12 1f11 1f15 1f13 1f74 1fc6 1fc3 1fc4 1fc2 1fc7 1f20 1f24 1f22 1f26 1f90 1f94 1f92 1f96 1f21 1f25 1f23 1f27 1f91 1f95 1f93 1f97 1f76 1fd6 390 1fd2 1f30 1f34 1f32 1f36 1f31 1f35 1f33 1f37 1f78 1f40 1f44 1f42 1f41 1f45 1f43 1fe5 1fe4 1f7a 1fe6 3b0 1fe2 1f50 1f54 1f52 1f56 1f51 1f55 1f53 1f57 1f7c 1ff6 1ff3 1ff4 1ff2 1ff7 1f60 1f64 1f62 1f66 1fa0 1fa4 1fa2 1fa6 1f61 1f65 1f63 1f67 1fa1 1fa5 1fa3 1fa7 3da 3dc 3de 3e0',hebrewWP6:'5d0 5d1 5d2 5d3 5d4 5d5 5d6 5d7 5d8 5d9 5da 5db 5dc 5dd 5de 5df 5e0 5e1 5e2 5e3 5e4 5e5 5e6 5e7 5e8 5e9 5ea 5be 5c0 5c3 5f3 5f4 5b0 5b1 5b2 5b3 5b4 5b5 5b6 5b7 5b8 5b9 5b9 5bb 5bc 5bd 5bf 5b7 fb1e 5f0 5f1 5f2 fb1f 591 596 20 5a4 59a 59b 5a3 5a5 5a6 5a7 5a2 592 593 594 595 597 598 599 5a8 5f3 5f3 5f4 20 5a9 5a0 59f 5ab 5ac 5af 5c4 5aa fb30 fb31 5d1 fb32 fb33 fb34 fb35 fb4b fb36 5d7 fb38 fb39 fb1d fb3b fb3a 5da 5da 5da 5da 5da 5da fb3c fb3e fb40 5d5 fb41 fb44 5e4 fb46 fb47 fb2b fb2d fb2a fb2c fb4a 5dc fb3c fb49 20aa',cyrillicWP6:'410 430 411 431 412 432 413 433 414 434 415 435 401 451 416 436 417 437 418 438 419 439 41a 43a 41b 43b 41c 43c 41d 43d 41e 43e 41f 43f 420 440 421 441 422 442 423 443 424 444 425 445 426 446 427 447 428 448 429 449 42a 44a 42b 44b 42c 44c 42d 44d 42e 44e 42f 44f 4d8 4d9 403 453 490 491 492 493 402 452 404 454 404 454 496 497 405 455 20 20 418 438 406 456 407 457 20 20 408 458 40c 45c 49a 49b 4c3 4c4 49c 49d 409 459 4a2 4a3 40a 45a 47a 47b 460 461 40b 45b 40e 45e 4ee 4ef 4ae 4af 4b0 4b1 194 263 4b2 4b3 425 445 4ba 4bb 47e 47f 40f 45f 4b6 4b7 4b8 4b9 428 448 462 463 466 467 46a 46b 46e 46f 470 471 472 473 474 475 410 430 415 435 404 454 418 438 406 456 407 457 41e 43e 423 443 42b 44b 42d 44d 42e 44e 42f 44f 410 430 400 450 401 451 40d 45d 41e 43e 423 443 42b 44b 42d 44d 42e 44e 42f 44f 301 300 308 306 326 328 304 20 201e 201c 10d0 10d1 10d2 10d3 10d4 10d5 10d6 10f1 10d7 10d8 10d9 10da 10db 10dc 10f2 10dd 10de 10df 10e0 10e1 10e2 10e3 10f3 10e4 10e5 10e6 10e7 10e8 10e9 10ea 10eb 10ec 10ed 10ee 10f4 10ef 10f0 10f5 10f6 10e3',phoneticWP6:'2b9 2ba 2bb 20 2bd 2bc 20 2be 2bf 310 2d0 2d1 306 32e 329 2c8 2cc 2c9 2ca 2cb 2cd 2ce 2cf 2c6 2c7 2dc 325 2da 32d 32c 323 308 324 31c 31d 31e 31f 320 321 322 32a 32b 2d2 2d3 361 356 5f 2017 33e 2db 327 233 30d 2b0 2b6 250 251 252 253 299 254 255 297 256 257 258 259 25a 25b 25c 25d 29a 25e 25f 278 261 260 262 29b 263 264 265 266 267 29c 268 26a 269 29d 29e 26b 26c 26d 29f 26e 28e 26f 270 271 272 273 274 276 277 2a0 279 27a 27b 27c 27d 27e 27f 280 281 282 283 284 285 286 287 288 275 289 28a 28c 28b 28d 3c7 28f 290 291 292 293 294 295 296 2a1 2a2 298 2a3 2a4 2a5 2a6 2a7 2a8',international2WP5:'323 324 2da 325 2bc 32d 2017 5f 138 32e 33e 2018 20 2bd 2db 327 321 322 30d 2019 329 20 621 2be 306 310 2032 2034',iconicWP5:'2665 2666 2663 2660 2642 2640 263c 263a 263b 266a 266c 25ac 2302 203c 221a 21a8 2310 2319 25d8 25d9 21b5 261e 261c 2713 2610 2612 2639 266f 266d 266e 260e 231a 231b 2104 23b5',greekWP5:'391 3b1 392 3b2 392 3d0 393 3b3 394 3b4 395 3b5 396 3b6 397 3b7 398 3b8 399 3b9 39a 3ba 39b 3bb 39c 3bc 39d 3bd 39e 3be 39f 3bf 3a0 3c0 3a1 3c1 3a3 3c3 3f9 3db 3a4 3c4 3a5 3c5 3a6 3d5 3a7 3c7 3a8 3c8 3a9 3c9 3ac 3ad 3ae 3af 3ca 3cc 3cd 3cb 3ce 3b5 3d1 3f0 3d6 1fe5 3d2 3c6 3c9 37e 387 384 a8 385 1fed 1fef 1fc0 1fbd 1fbf 1fbe 1fce 1fde 1fcd 1fdd 1fcf 1fdf 384 1fef 1fc0 1fbd 1fbf 1fce 1fde 1fcd 1fdd 1fcf 1fdf 1f70 1fb6 1fb3 1fb4 1fb7 1f00 1f04 1f02 1f06 1f80 1f84 1f86 1f01 1f05 1f03 1f07 1f81 1f85 1f87 1f72 1f10 1f14 1f13 1f11 1f15 1f13 1f74 1fc6 1fc3 1fc4 1fc2 1fc7 1f20 1f24 1f22 1f26 1f90 1f94 1f96 1f21 1f25 1f23 1f27 1f91 1f95 1f97 1f76 1fd6 390 1fd2 1f30 1f34 1f32 1f36 1f31 1f35 1f33 1f37 1f78 1f40 1f44 1f42 1f41 1f45 1f43 1f7a 1fe6 3b0 1fe3 1f50 1f54 1f52 1f56 1f51 1f55 1f53 1f57 1f7c 1ff6 1ff3 1ff4 1ff2 1ff7 1f60 1f64 1f62 1f66 1fa0 1fa4 1fa6 1f61 1f65 1f63 1f67 1fa1 1fa5 1fa7 374 375 3db 3dd 3d9 3e1 386 388 389 38a 38c 38e 38f 3aa 3ab 1fe5',hebrewWP5:'5d0 5d1 5d2 5d3 5d4 5d5 5d6 5d7 5d8 5d9 5da 5db 5dc 5dd 5de 5df 5e0 5e1 5e2 5e3 5e4 5e5 5e6 5e7 5e8 5e9 5ea 5be 5c0 5c3 5f3 5f4 5b0 5b1 5b2 5b3 5b4 5b5 5b6 5b7 5b8 5b9 5ba 5bb 5bc 5bd 5bf 5b7 fbe1 5f0 5f1 5f2 591 596 5ad 5a4 59a 59b 5a3 5a5 5a6 5a7 9aa 592 593 594 595 597 598 599 5a8 59c 59d 59e 5a1 5a9 5a0 59f 5ab 5ac 5af 5c4 544 5d0 fb31 fb32 fb33 fb34 fb35 fb4b fb36 5d7 fb38 fb39 fb3b fb3a 5da 5da 5da 5da 5da 5da fb3c fb3e fb40 5df fb41 fb44 fb46 fb47 fb2b fb2d fb2a fb2c fb4a fb4c fb4e fb1f fb1d',cyrillicWP5:'410 430 411 431 412 432 413 433 414 434 415 435 401 451 416 436 417 437 418 438 419 439 41a 43a 41b 43b 41c 43c 41d 43d 41e 43e 41f 43f 420 440 421 441 422 442 423 443 424 444 425 445 426 446 427 447 428 448 429 449 42a 44a 42b 44b 42c 44c 42d 44d 42e 44e 42f 44f 490 491 402 452 403 453 404 454 405 455 406 456 407 457 408 458 409 459 40a 45a 40b 45b 40c 45c 40e 45e 40f 45f 462 463 472 473 474 475 46a 46b a640 a641 429 449 4c0 4cf 466 467 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 400 450 0 0 40d 45d 0 0 0 0 0 0 0 0 0 0 0 0 301 300',low:'e5 c5 e6 c6 e4 c4 e1 e0 e2 e3 c3 e7 c7 eb e9 c9 e8 ea ed f1 d1 f8 d8 f5 d5 f6 d6 fc dc fa f9 df'};
const SIZE6=[4, 5, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 8, 8, -1],SIZE5=[4, 9, 11, 3, 3, 5, 6, 7, 4, 5, 6, 6, 8, 10, 10, 12];
  const bad=m=>{throw Error(m);};
  const maps={};
  const table=k=>maps[k]||(maps[k]=TABLES[k].split(' ').map(x=>parseInt(x,16)));
  const SET6=[null,'multinationalWP6','phoneticWP6','boxdrawingWP6','typographicWP6','iconicWP6','mathWP6','mathextWP6','greekWP6','hebrewWP6','cyrillicWP6'];
  const SET5=[null,'multinationalWP6','international2WP5','boxdrawingWP6','typographicWP6','iconicWP5','mathWP6','mathextWP6','greekWP5','hebrewWP5','cyrillicWP5'];

  function extract(b){
    if(!(b.length>16&&b[0]===0xff&&b[1]===0x57&&b[2]===0x50&&b[3]===0x43))bad('This is not a WordPerfect 5 or later document.');
    const start=(b[4]|b[5]<<8|b[6]<<16|b[7]<<24)>>>0,major=b[10];
    if(b[9]!==10&&b[9]!==44)bad('This WordPerfect file is not a text document (it may be a macro, graphic or settings file).');
    if(b[12]|b[13])bad('This document is password protected.');
    if(major!==0&&major!==2)bad('This WordPerfect version is not supported.');
    if(start<16||start>b.length)bad('This document is damaged.');
    const out=[];let skip=false,unknown=0,i=start;
    const put=s=>{if(!skip)out.push(s);};
    const ends=()=>!out.length||out[out.length-1].endsWith('\n');
    const row=()=>{if(!ends())put('\n');};
    const ext=(set,ch,sets)=>{
      let code;
      if(set===0)code=ch>=0x20&&ch<0x7f?ch:0x20;
      else if(sets[set])code=table(sets[set])[ch];
      if(code)put(String.fromCodePoint(code));else{unknown++;put('?');}
    };
    const damaged=()=>bad('This document is damaged or cut off.');
    if(major===2){
      while(i<b.length){
        const c=b[i];
        if(c===0){i++;continue;}
        if(c<=0x20){put(String.fromCharCode(table('low')[c-1]));i++;continue;}
        if(c<=0x7f){put(String.fromCharCode(c));i++;continue;}
        if(c<0xd0){
          if(c===0x80||(c>=0xcd&&c<=0xcf))put(' ');
          else if(c===0x81)put('\u00a0');
          else if(c===0x84)put('-');
          else if(c===0x87||(c>=0xb7&&c<=0xb9)||(c>=0xca&&c<=0xcc)||c===0xb4||c===0xc7||(c>=0xc8&&c<=0xc9)||c===0xb5||c===0xb6)put('\n');
          else if(c===0xc6)put('\t');
          else if(c>=0xbd&&c<=0xc5)row();
          i++;continue;
        }
        if(c<0xf0){
          if(i+4>b.length)damaged();
          const sub=b[i+1],size=b[i+2]|b[i+3]<<8;
          if(size<5||i+size>b.length||b[i+size-1]!==c)damaged();
          if(c===0xd0){
            if(sub>=1&&sub<=3)put(' ');
            else if((sub>=4&&sub<=9)||(sub>=0x17&&sub<=0x1c))put('\n');
            else if(sub===0x0a)put('\t');
            else if(sub>=0x0b&&sub<=0x13)row();
          }else if(c===0xe0&&sub!==0)put('\t');
          i+=size;continue;
        }
        const size=SIZE6[c-0xf0];
        if(size<2||i+size>b.length||b[i+size-1]!==c)damaged();
        if(c===0xf0)ext(b[i+2],b[i+1],SET6);
        else if(c===0xf1){if(b[i+1]===0)skip=true;else if(b[i+1]===1)skip=false;} // text kept only for Undo
        i+=size;
      }
    }else{
      while(i<b.length){
        const c=b[i];
        if(c===0x0a||c===0x0c){put('\n');i++;}
        else if(c===0x0b||c===0x0d){put(' ');i++;}
        else if(c>=0x20&&c<=0x7e){put(String.fromCharCode(c));i++;}
        else if(c<0xc0||c===0xff){
          if(c===0x8c||c===0x90||c===0x99)put('\n');
          else if(c>=0x93&&c<=0x95)put(' ');
          else if(c===0xa0)put('\u00a0');
          else if(c>=0xa9&&c<=0xab)put('-');
          i++;
        }else if(c<0xd0){
          const size=SIZE5[c-0xc0];
          if(size<2||i+size>b.length||b[i+size-1]!==c)damaged();
          if(c===0xc0)ext(b[i+2],b[i+1],SET5);
          else if(c===0xc1||c===0xc2)put('\t');
          i+=size;
        }else{
          if(i+4>b.length)damaged();
          const sub=b[i+1],end=i+4+(b[i+2]|b[i+3]<<8);
          if(end>b.length||b[end-1]!==c)damaged();
          if(c===0xdc||c===0xdd){if(sub===0)put('\t');else row();}
          i=end;
        }
      }
    }
    const text=out.join('').replace(/\u00ad/g,'').replace(/(\p{L})\u0313/gu,'$1\u2019');
    if(!text.trim())bad('No body text was found in this document.');
    if(unknown>20&&unknown>text.length/20)bad('This document uses a symbol set this page cannot read.');
    return text;
  }
  window.ConvertWordPerfect=async file=>{
    if(file.size>50<<20)bad('WordPerfect files are limited to 50 MB here.');
    return new Blob([extract(new Uint8Array(await file.arrayBuffer()))],{type:'text/plain;charset=utf-8'});
  };
})();
