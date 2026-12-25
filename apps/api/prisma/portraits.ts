/**
 * Portraits for the fake people of the dev seed. They are drawn here and show nobody real.
 * The same person keeps the same face, hair and skin on every photo; the place and the clothes change.
 */
const SKIN = [['#C98A5E', '#A9693F'], ['#B57548', '#93562F'], ['#D9A173', '#B97D4E'], ['#8F5834', '#6F4024'], ['#E3B188', '#C48B5F']] as const;
const HAIR = ['#17110F', '#241712', '#0E0D10', '#2E1D15'] as const;
const CLOTHES = ['#E9573F', '#F1E7D6', '#1F5D50', '#2B4C7E', '#D9A441', '#7A2E4D', '#EDEFF2', '#3B3F46'] as const;

const at = <T>(a: readonly T[], n: number): T => a[Math.abs(n) % a.length]!;

/** Four places: beach at sunset, hills, a wall in daylight, a lit street at night. */
function place(n: number): string {
  switch (n % 4) {
    case 0:
      return `<rect width="900" height="1125" fill="url(#dusk)"/><circle cx="690" cy="330" r="92" fill="#FFF1CF" opacity=".95"/>
        <rect y="600" width="900" height="525" fill="#2D6E78"/><path d="M0 640 Q225 615 450 640 T900 640 V660 H0Z" fill="#F7C98B" opacity=".55"/><path d="M0 830 Q300 780 900 850 V1125 H0Z" fill="#D8B07C"/>`;
    case 1:
      return `<rect width="900" height="1125" fill="url(#day)"/><path d="M0 560 L190 360 L380 540 L600 300 L900 580 V1125 H0Z" fill="#6FA58B"/>
        <path d="M0 720 Q240 560 500 690 T900 660 V1125 H0Z" fill="#3E7F63"/><path d="M0 880 Q300 760 900 860 V1125 H0Z" fill="#24594A"/>`;
    case 2:
      return `<rect width="900" height="1125" fill="${at(['#E8B04A', '#D9785A', '#7FA7A0', '#C9A58B'], n >> 2)}"/><path d="M0 0 H420 L120 1125 H0Z" fill="#fff" opacity=".13"/>
        <path d="M900 180 C770 200 720 330 740 450 C800 400 870 380 900 390Z" fill="#2F6B4F"/><path d="M900 330 C800 370 770 480 800 590 C840 540 880 520 900 520Z" fill="#3F8562"/>`;
    default:
      return `<rect width="900" height="1125" fill="#1B1B2C"/><g filter="url(#soft)">${[[130, 210, 70, '#F6A93B'], [330, 120, 42, '#E9573F'], [560, 190, 58, '#FFD98A'], [780, 300, 78, '#F6A93B'], [90, 480, 46, '#7CC4B4'], [820, 560, 60, '#E9573F'], [690, 70, 36, '#7CC4B4']]
        .map(([x, y, r, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".75"/>`).join('')}</g>`;
  }
}

export function portraitSvg(person: number, photo: number, woman: boolean): string {
  const [skin, shade] = at(SKIN, person * 7 + 3);
  const hair = at(HAIR, person * 5 + 1);
  const cloth = at(CLOTHES, person * 3 + photo * 5);
  const style = Math.floor(person / 2) % 3;
  const beard = !woman && person % 4 !== 1;
  const zoom = [1.12, 0.92, 1.3][photo % 3]!;
  const shift = [0, -70, 50][photo % 3]!;

  const hairBack = woman
    ? [
        `<path d="M262 470 C240 250 350 170 450 170 C560 170 660 250 640 470 C660 640 690 760 650 900 H250 C210 760 245 640 262 470Z" fill="${hair}"/>`,
        `<circle cx="450" cy="178" r="78" fill="${hair}"/><path d="M280 470 C262 270 350 200 450 200 C550 200 638 270 620 470 L600 600 H300Z" fill="${hair}"/>`,
        `<path d="M268 470 C240 260 340 175 450 175 C565 175 660 260 632 470 C650 560 640 640 610 690 H290 C260 640 252 560 268 470Z" fill="${hair}"/>`,
      ][style]!
    : `<path d="M290 440 C270 250 350 190 460 190 C580 190 630 270 610 440Z" fill="${hair}"/>`;
  const hairFront = woman
    ? [
        `<path d="M300 440 C300 300 370 245 452 245 C420 320 370 370 300 440Z M600 440 C600 300 530 245 452 245 C480 320 530 370 600 440Z" fill="${hair}"/>`,
        `<path d="M302 430 C300 290 380 240 450 240 C520 240 600 290 598 430 C570 340 520 300 450 300 C380 300 330 340 302 430Z" fill="${hair}"/>`,
        `<path d="M298 450 C290 290 390 235 470 240 C560 246 606 320 602 450 C590 370 560 320 510 300 C440 360 360 380 298 450Z" fill="${hair}"/>`,
      ][style]!
    : [
        `<path d="M298 430 C280 280 370 205 470 215 C570 215 620 300 602 430 C592 370 570 335 540 318 C470 340 370 330 330 330 C312 355 302 390 298 430Z" fill="${hair}"/>`,
        `<path d="M298 430 C292 300 360 232 450 232 C540 232 608 300 602 430 C594 360 560 318 450 312 C340 318 306 360 298 430Z" fill="${hair}"/>`,
        `<path d="M296 430 C270 290 350 180 480 195 C600 190 630 310 604 430 C596 372 580 340 556 322 C500 300 420 356 330 336 C312 360 302 392 296 430Z" fill="${hair}"/>`,
      ][style]!;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1125" viewBox="0 0 900 1125">
  <defs>
    <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6C4A7E"/><stop offset=".3" stop-color="#E9725A"/><stop offset=".55" stop-color="#FBC67C"/></linearGradient>
    <linearGradient id="day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8CC4DC"/><stop offset=".6" stop-color="#E8F0E4"/></linearGradient>
    <radialGradient id="face" cx=".42" cy=".38" r=".8"><stop offset=".35" stop-color="${skin}"/><stop offset="1" stop-color="${shade}"/></radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="14"/></filter>
    <clipPath id="head"><path d="M300 420 C300 280 370 235 450 235 C530 235 600 280 600 420 C600 560 530 650 450 650 C370 650 300 560 300 420Z"/></clipPath>
  </defs>
  ${place(person + photo * 3)}
  <g transform="translate(${450 + shift} 1125) scale(${zoom}) translate(-450 -1010)">
    ${hairBack}
    <path d="M385 580 H515 V730 C515 790 385 790 385 730Z" fill="${shade}"/>
    <path d="M110 1130 C120 850 260 770 385 725 C400 790 500 790 515 725 C640 770 780 850 790 1130Z" fill="${cloth}"/>
    ${woman ? `<path d="M385 725 C400 830 500 830 515 725 L540 735 C520 870 380 870 360 735Z" fill="${skin}"/><path d="M372 742 C400 850 500 850 528 742" fill="none" stroke="#E8C15A" stroke-width="6"/><circle cx="450" cy="826" r="10" fill="#E8C15A"/>`
      : `<path d="M385 725 C410 790 490 790 515 725 L548 742 L470 850 L450 815 L430 850 L352 742Z" fill="#fff" opacity=".22"/>`}
    <circle cx="300" cy="445" r="28" fill="${shade}"/><circle cx="600" cy="445" r="28" fill="${shade}"/>
    <path d="M300 420 C300 280 370 235 450 235 C530 235 600 280 600 420 C600 560 530 650 450 650 C370 650 300 560 300 420Z" fill="url(#face)"/>
    ${beard ? `<g clip-path="url(#head)"><path d="M290 455 C320 500 350 520 385 512 C420 500 480 500 515 512 C550 520 580 500 610 455 V680 H290Z" fill="${hair}" opacity=".88"/><path d="M402 556 C430 540 470 540 498 556 C480 590 420 590 402 556Z" fill="${shade}"/></g>` : ''}
    <ellipse cx="355" cy="505" rx="34" ry="20" fill="#E9573F" opacity="${beard ? 0 : 0.16}"/><ellipse cx="545" cy="505" rx="34" ry="20" fill="#E9573F" opacity="${beard ? 0 : 0.16}"/>
    <path d="M345 398 Q382 376 418 396 M482 396 Q518 376 555 398" fill="none" stroke="${hair}" stroke-width="${woman ? 9 : 14}" stroke-linecap="round"/>
    <g fill="#fff"><path d="M350 440 Q383 414 416 440 Q383 462 350 440Z"/><path d="M484 440 Q517 414 550 440 Q517 462 484 440Z"/></g>
    <g fill="#24140E"><circle cx="384" cy="438" r="14"/><circle cx="516" cy="438" r="14"/></g><g fill="#fff"><circle cx="389" cy="433" r="4"/><circle cx="521" cy="433" r="4"/></g>
    <path d="M350 440 Q383 414 416 440 M484 440 Q517 414 550 440" fill="none" stroke="#24140E" stroke-width="${woman ? 7 : 4}" stroke-linecap="round"/>
    <path d="M452 440 C446 480 432 500 440 510 C450 518 462 516 468 508" fill="none" stroke="${shade}" stroke-width="8" stroke-linecap="round"/>
    <path d="M398 555 Q450 ${beard ? 568 : 572} 502 555 Q450 ${beard ? 606 : 616} 398 555Z" fill="#fff"/>
    <path d="M396 554 Q450 ${beard ? 570 : 574} 504 554 M398 556 Q450 612 502 556" fill="none" stroke="${woman ? '#B23A3A' : '#8A4436'}" stroke-width="${woman ? 11 : 6}" stroke-linecap="round"/>
    ${woman && person % 3 === 0 ? '<circle cx="450" cy="378" r="8" fill="#B3261E"/>' : ''}
    ${hairFront}
    ${woman ? '<circle cx="298" cy="492" r="11" fill="#E8C15A"/><circle cx="602" cy="492" r="11" fill="#E8C15A"/>' : ''}
    ${person % 5 === 2 ? '<g fill="none" stroke="#1C1C1F" stroke-width="7"><rect x="336" y="408" width="98" height="66" rx="28"/><rect x="466" y="408" width="98" height="66" rx="28"/><path d="M434 432 Q450 424 466 432"/></g>' : ''}
  </g>
</svg>`;
}
