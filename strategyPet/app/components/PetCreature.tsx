'use client';

import type { PetMood, PetSpecies } from '../../src/mood';

export function PetCreature({
  species,
  mood,
  size = 132,
}: {
  species: PetSpecies;
  mood: PetMood;
  size?: number;
}) {
  const fill =
    species === 'sprout' ? '#8eab7c' : species === 'pebble' ? '#c8b49d' : '#dfe5e8';
  const stroke = '#2b2721';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 140"
      role="img"
      aria-label={`${species} creature looking ${mood}`}
    >
      {/* Worried: gentle soft paper rain cloud overhead */}
      {mood === 'worried' ? (
        <g opacity="0.9">
          <path
            d="M42 26a12 12 0 0 1 23-4 10 10 0 0 1 18 4 9 9 0 0 1 1 18H44a9 9 0 0 1-2-18Z"
            fill="#d9dde0"
            stroke={stroke}
            strokeWidth="2"
          />
          <line
            className="pt-rain-drop"
            x1="56"
            y1="48"
            x2="54"
            y2="56"
            stroke="#5f7682"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            className="pt-rain-drop pt-rain-drop-2"
            x1="72"
            y1="48"
            x2="70"
            y2="56"
            stroke="#5f7682"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            className="pt-rain-drop pt-rain-drop-3"
            x1="88"
            y1="48"
            x2="86"
            y2="56"
            stroke="#5f7682"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      ) : null}

      {/* Sprout head leaf (blooms brighter & sways gently) */}
      {species === 'sprout' ? (
        <g className="pt-leaf-sway">
          <path
            d="M70 54 C68 38, 52 28, 42 36 C48 48, 62 50, 70 54 Z"
            fill={mood === 'thriving' ? '#4f7a49' : '#6f8b6a'}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M70 54 C72 36, 90 26, 99 35 C92 48, 78 50, 70 54 Z"
            fill={mood === 'thriving' ? '#70a35a' : '#8eab7c'}
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </g>
      ) : null}

      {/* Resting: tiny sleepy dots */}
      {mood === 'resting' ? (
        <g fill="#5c554b" fontFamily="serif" fontStyle="italic" fontWeight="700" fontSize="14">
          <text x="98" y="54">z</text>
          <text x="108" y="42" fontSize="11">z</text>
        </g>
      ) : null}

      {/* Body silhouette */}
      {species === 'pebble' ? (
        <path
          d="M28 96 C26 68, 48 52, 72 52 C98 52, 114 70, 112 96 C110 116, 92 124, 70 124 C46 124, 30 114, 28 96 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
        />
      ) : species === 'cloud' ? (
        <path
          d="M34 102 C22 102, 20 80, 36 74 C36 52, 62 44, 76 56 C94 46, 114 58, 108 76 C122 82, 118 104, 102 106 C96 120, 44 122, 34 102 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      ) : (
        <ellipse cx="70" cy="88" rx="40" ry="34" fill={fill} stroke={stroke} strokeWidth="2.5" />
      )}

      {/* Soft rosy cheeks */}
      <ellipse cx="48" cy="92" rx="6" ry="3.5" fill="#d99a7e" opacity="0.55" />
      <ellipse cx="92" cy="92" rx="6" ry="3.5" fill="#d99a7e" opacity="0.55" />

      {/* Eyes by mood */}
      {mood === 'resting' ? (
        <g fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round">
          <path d="M51 84 Q56 89 61 84" />
          <path d="M79 84 Q84 89 89 84" />
        </g>
      ) : mood === 'worried' ? (
        <g>
          <circle cx="56" cy="84" r="4" fill={stroke} />
          <circle cx="84" cy="84" r="4" fill={stroke} />
          <path d="M48 75 L60 72" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M92 75 L80 72" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <circle cx="56" cy="82" r={mood === 'thriving' ? 5 : 4.2} fill={stroke} />
          <circle cx="84" cy="82" r={mood === 'thriving' ? 5 : 4.2} fill={stroke} />
          <circle cx="57.5" cy="80.5" r="1.6" fill="#fcf8ef" />
          <circle cx="85.5" cy="80.5" r="1.6" fill="#fcf8ef" />
        </g>
      )}

      {/* Mouth by mood */}
      {mood === 'thriving' ? (
        <path
          d="M59 95 Q70 107 81 95"
          fill="none"
          stroke={stroke}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ) : mood === 'content' ? (
        <path
          d="M62 96 Q70 102 78 96"
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ) : mood === 'worried' ? (
        <path
          d="M63 100 Q70 95 77 100"
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ) : (
        <line x1="65" y1="97" x2="75" y2="97" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function HabitatHills({ mood }: { mood: PetMood }) {
  return (
    <svg className="pt-hills-svg" viewBox="0 0 800 270" preserveAspectRatio="none" aria-hidden="true">
      {mood === 'thriving' ? <circle className="pt-sun-pulse" cx="660" cy="64" r="36" fill="#f0d99e" /> : null}
      {mood === 'resting' ? (
        <path d="M660 44a24 24 0 1 0 18 39 20 20 0 1 1-18-39Z" fill="#bfc8cf" />
      ) : null}
      <path d="M0 190 Q210 120 440 175 T800 155 L800 270 L0 270 Z" fill="#c9d2bc" />
      <path d="M0 212 Q180 165 400 210 T800 188 L800 270 L0 270 Z" fill="#8fa685" />
      <path d="M0 236 Q260 205 520 238 T800 220 L800 270 L0 270 Z" fill="#5e7c5a" />
    </svg>
  );
}
