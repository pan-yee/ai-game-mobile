import { hasGoldenRankInsignia } from './ranks20';

export interface VictoryPosterData {
  stageName: string;
  chapterName: string;
  faction: string;
  stars: number;
  generalName: string;
  rankName: string;
  rankTier?: number;
  kills: number;
  citiesCaptured: number;
  totalCamps?: number;
  elapsed?: number;
  wave?: number;
  totalWaves?: number;
  synergies?: readonly string[];
  towersBuilt: number;
  accountPower: number;
  weaponName: string;
}

const GAME_HOST = 'ai-game-zhanguo-3d.pages.dev';
const QUOTE = '胜兵先胜而后求战。';
const TITLE = '《战国烽火录 3D》· 大捷战报';

function count(value = 0): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

export function formatVictoryPoster(data: VictoryPosterData) {
  const stars = Math.min(3, count(data.stars));
  const wave = data.wave === undefined ? '—' : `${count(data.wave)}${data.totalWaves ? ` / ${count(data.totalWaves)}` : ''}`;
  const time = data.elapsed === undefined ? '—' : `${count(data.elapsed)}s`;
  const stats = [
    ['推进波次', wave], ['斩敌数', String(count(data.kills))],
    [data.totalCamps === undefined ? '攻占城池' : '拔除敌营', data.totalCamps === undefined ?
      String(count(data.citiesCaptured)) : `${count(data.citiesCaptured)} / ${count(data.totalCamps)}`],
    [data.elapsed === undefined ? '筑城数' : '作战耗时', data.elapsed === undefined ? String(count(data.towersBuilt)) : time],
    ['综合战力', String(count(data.accountPower))]
  ] as const;
  return {
    stage: `${data.chapterName} · ${data.stageName}`,
    general: `${data.generalName} · ${data.rankName}`,
    stars, wave, time, stats,
    synergyNames: data.synergies?.slice(0, 4) ?? []
  };
}

export function getVictoryPosterShareText(data: VictoryPosterData): string {
  const details = formatVictoryPoster(data);
  return [
    TITLE,
    details.stage,
    `${details.general} · ${details.stars}星`,
    details.stats.map(([label, value]) => `${label} ${value}`).join(' · '),
    ...(details.synergyNames.length ? [`传奇羁绊 · ${details.synergyNames.join(' · ')}`] : []),
    `https://${GAME_HOST}`
  ].join('\n');
}

export function renderVictoryPosterDataUrl(data: VictoryPosterData): string {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const details = formatVictoryPoster(data);
    const lacquer = ctx.createLinearGradient(0, 0, 720, 1080);
    lacquer.addColorStop(0, '#461f20');
    lacquer.addColorStop(0.42, '#171617');
    lacquer.addColorStop(1, '#271b15');
    ctx.fillStyle = lacquer;
    ctx.fillRect(0, 0, 720, 1080);

    ctx.strokeStyle = '#cba663';
    ctx.lineWidth = 3;
    ctx.strokeRect(21, 21, 678, 1038);
    ctx.lineWidth = 1;
    ctx.strokeRect(30, 30, 660, 1020);
    for (const [x, y, sx, sy] of [[38, 38, 1, 1], [682, 38, -1, 1], [38, 1042, 1, -1], [682, 1042, -1, -1]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, sy);
      ctx.beginPath();
      ctx.moveTo(0, 76);
      ctx.lineTo(0, 0);
      ctx.lineTo(76, 0);
      ctx.lineTo(63, 12);
      ctx.lineTo(13, 12);
      ctx.lineTo(13, 63);
      ctx.lineTo(24, 51);
      ctx.lineTo(24, 24);
      ctx.lineTo(51, 24);
      ctx.stroke();
      ctx.restore();
    }

    const write = (value: string, x: number, y: number, size: number, color: string, maxWidth: number, bold = false) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${bold ? 'bold ' : ''}${size}px "Songti SC", SimSun, "Microsoft YaHei", serif`;
      ctx.fillStyle = color;
      ctx.fillText(value, x, y, maxWidth);
    };
    const gold = '#ffe2a8';
    const ink = '#ead0a4';
    const seal = (x: number, y: number, size: number, label: string, fontSize: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.085);
      ctx.fillStyle = '#9b272e';
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.strokeStyle = '#f2ab85';
      ctx.strokeRect(-size / 2 + 5, -size / 2 + 5, size - 10, size - 10);
      write(label, 0, 0, fontSize, '#ffdec0', size - 18, true);
      ctx.restore();
    };

    write(TITLE, 360, 101, 28, gold, 580, true);
    write(details.stage, 360, 177, 47, gold, 570, true);
    seal(360, 289, 126, '大捷', 45);
    write('★'.repeat(details.stars) + '☆'.repeat(3 - details.stars), 360, 397, 48, '#ffc967', 350, true);
    seal(176, 467, 56, data.faction, 29);
    if (hasGoldenRankInsignia(data.rankTier ?? 0)) {
      write(data.generalName, 288, 467, 29, gold, 126, true);
      seal(380, 467, 38, '爵', 20);
      write(data.rankName, 477, 467, 29, gold, 140, true);
    } else {
      write(details.general, 392, 467, 30, gold, 330, true);
    }

    details.stats.forEach(([label, value], i) => {
      const x = i === 4 ? 217 : 61 + (i % 2) * 304;
      const y = 529 + Math.floor(i / 2) * 86;
      ctx.fillStyle = '#39291f';
      ctx.fillRect(x, y, 294, 74);
      ctx.strokeStyle = '#916a40';
      ctx.strokeRect(x, y, 294, 74);
      write(label, x + 78, y + 37, 20, ink, 123);
      write(value, x + 204, y + 37, 34, gold, 149, true);
    });
    write(`神兵 · ${data.weaponName}`, 360, 803, 23, ink, 580);
    if (details.synergyNames.length) {
      write('传奇羁绊', 360, 854, 21, '#d6a55d', 570, true);
      write(details.synergyNames.join(' · '), 360, 893, 25, gold, 580, true);
    }
    write(`「${QUOTE}」《孙子兵法》`, 360, 953, 21, ink, 580);
    write(`${GAME_HOST} · 手机/PC秒开`, 360, 1013, 17, '#cba663', 570);
    const png = canvas.toDataURL('image/png');
    return png.startsWith('data:image/png;base64,') ? png : '';
  } catch {
    return '';
  }
}
