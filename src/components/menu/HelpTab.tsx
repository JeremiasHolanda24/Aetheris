import React from 'react';

const GUIDE_LINES: ReadonlyArray<{ title: string; text: string }> = [
  {
    title: 'Voar',
    text: 'Use o manche à esquerda (ou WASD) para manobrar e Acelerar/Turbo (ou Espaço) para ganhar velocidade.',
  },
  {
    title: 'Pousar',
    text: 'Aproxime-se do solo em baixa velocidade e toque em POUSAR (ou L) para descer a pé com o traje.',
  },
  {
    title: 'Coletar',
    text: 'Chegue perto de cristais, sucata ou relíquias e segure COLETAR (ou E) até encher a mochila.',
  },
  {
    title: 'Estação',
    text: 'Localize a estação orbital Aetheris-9, pouse na plataforma e use os terminais para vender e melhorar a nave.',
  },
  {
    title: 'Sonar',
    text: 'Toque no botão circular do sonar à direita (ou Q) para revelar pontos de interesse e a estação.',
  },
];

export const HelpTab: React.FC = () => (
  <div className="flex flex-col gap-3">
    <h3 className="hud-label text-xs font-semibold text-[var(--hud-cyan-bright)]">
      Como jogar
    </h3>
    <ol className="flex flex-col gap-2.5 text-xs">
      {GUIDE_LINES.map((item, idx) => (
        <li
          key={item.title}
          className="flex items-start gap-3 pb-2 border-b border-white/5 last:border-b-0"
        >
          <span className="font-mono-tabular text-[var(--hud-amber-bright)] font-semibold shrink-0 w-4">
            {idx + 1}.
          </span>
          <div className="leading-relaxed">
            <strong className="text-slate-100 font-semibold">{item.title}:</strong>{' '}
            <span className="text-slate-300">{item.text}</span>
          </div>
        </li>
      ))}
    </ol>
  </div>
);
