export const starIntroStyle='<link rel="preload" href="/star-intro.js?v=1" as="script"><link rel="stylesheet" href="/star-intro.css?v=1">';

export function starIntro(){
 return `<template id="star-intro-template">
  <dialog class="star-intro" aria-labelledby="star-intro-title" aria-describedby="star-intro-tagline">
   <div class="star-intro-light" aria-hidden="true"></div>
   <svg class="star-intro-waves" viewBox="0 0 1600 480" preserveAspectRatio="none" aria-hidden="true">
    <defs>
     <linearGradient id="star-intro-wave-ink">
      <stop stop-color="#805038" stop-opacity=".05"/>
      <stop offset=".32" stop-color="#e3a879" stop-opacity=".45"/>
      <stop offset=".66" stop-color="#f5bf88" stop-opacity=".87"/>
      <stop offset="1" stop-color="#8a573f" stop-opacity=".2"/>
     </linearGradient>
    </defs>
    <g fill="none" stroke="url(#star-intro-wave-ink)">
     <path d="M-160 224C120 159 247 207 432 269S735 356 894 254s261-145 462-98 306 7 418-60" stroke-width="1.3"/>
     <path d="M-160 239C117 165 245 218 426 277s303 87 471-14 261-144 457-104 304 16 420-52" stroke-width="1.05" opacity=".85"/>
     <path d="M-160 259C102 176 244 228 424 285s310 88 477-8 250-139 449-107 310 23 424-44" opacity=".65"/>
     <path d="M-160 279C96 195 236 239 421 294s319 89 485-3 240-135 439-110 312 30 429-37" opacity=".49"/>
     <path d="M-160 301C89 215 230 253 417 304s329 90 491 0 234-130 434-111 313 36 432-28" opacity=".36"/>
     <path d="M-160 324C82 235 226 269 413 314s338 90 498 3 226-123 426-113 320 40 437-20" opacity=".27"/>
    </g>
   </svg>
   <div class="star-intro-lockup">
    <p id="star-intro-title" class="star-intro-title">STAR <span>90</span></p>
    <div class="star-intro-rule" aria-hidden="true"></div>
    <p id="star-intro-tagline" class="star-intro-tagline">90 DIAS PARA TRANSFORMAR A GESTÃO DA SUA EMPRESA</p>
   </div>
   <button class="star-intro-skip" type="button" autofocus>Pular abertura</button>
  </dialog>
 </template><script src="/star-intro.js?v=1"></script>`;
}
