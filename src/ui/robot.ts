// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

export const face = `<svg data-xz-bot="ready" viewBox="0 0 56 48" width="48" height="42" fill="none" aria-hidden="true">
  <ellipse class="xz-shadow" cx="28" cy="45" rx="14" ry="1.7" fill="#507ee0" opacity=".2"/>
  <g class="xz-body" stroke-linecap="round">
    <path d="M28 12V6" stroke="#4266d9" stroke-width="2.8"/>
    <circle class="xz-lamp" cx="28" cy="5" r="4" fill="#4176ff"/><circle cx="27" cy="4" r="1.2" fill="white"/>
    <rect x="3" y="19" width="50" height="15" rx="5.5" fill="#234fbb"/>
    <rect x="2.6" y="19.8" width="51" height="12.4" rx="4" fill="#6099ff"/>
    <path class="xz-ear" d="M5.6 23v5 M50.4 23v5" stroke="var(--lit)" stroke-width="2.8"/>
    <rect x="7" y="8.5" width="42" height="34" rx="14" fill="#2d57c9"/>
    <rect x="8.6" y="9.9" width="38.8" height="30.5" rx="12.4" fill="#c4daff"/>
    <rect x="9.1" y="10" width="37.8" height="27.8" rx="12" fill="#f5f9ff"/>
    <rect x="11" y="13.5" width="34" height="23" rx="9.6" fill="#89b4ff"/>
    <rect x="11.5" y="14.5" width="33" height="21.3" rx="9.2" fill="#112653"/>
    <path d="M15 20.5q1.5-4 7-4h10" stroke="#2c4480" stroke-width="1.5"/>
    <g class="expression" stroke="var(--lit)">
      <path class="nap" d="M17 25q3 3 6 0m10 0q3 3 6 0M27 30h2" stroke-width="2.2"/>
      <g class="awake">
        <path class="xz-eyes" d="M20 22v4 M36 22v4" stroke-width="4.8"/>
        <path class="smile" d="M24.7 29.4q3.3 4 6.6 0" stroke-width="2"/>
      </g>
      <path d="M16 29h2 M38 29h2" stroke="#ff9eae" stroke-width="2"/>
      <g class="xz-voice" stroke="none" fill="var(--lit)">${[3, 6, 9, 6, 3].map((h, i) => `<rect x="${21 + i * 3}" y="${30 - h / 2}" width="2.1" height="${h}" rx="1"/>`).join('')}</g>
    </g>
    <g class="xz-dots" fill="var(--lit)"><circle cx="20" cy="25" r="2.6"/><circle cx="28" cy="25" r="2.6"/><circle cx="36" cy="25" r="2.6"/></g>
    <path class="xz-wave" d="M-.4 21q-3 5.5 0 11m56.8-11q3 5.5 0 11" stroke="#0eab88" stroke-width="2.2"/>
  </g>
</svg>`
