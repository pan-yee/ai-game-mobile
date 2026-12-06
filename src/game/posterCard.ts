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
  nickname?: string;
  shareUrl?: string;
  mode?: 'campaign' | 'endless' | 'weekly';
  endlessWave?: number;
}

const GAME_HOST = 'ai-game-zhanguo-3d.pages.dev';
const QUOTE = '胜兵先胜而后求战。';
const TITLE_CAMPAIGN = '《战国烽火录 3D》· 大捷战报';
const TITLE_ENDLESS = '《战国烽火录 3D》· 无尽战绩';
const TITLE_WEEKLY = '《战国烽火录 3D》· 周赛战报';

function count(value = 0): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function resolveShareHost(shareUrl?: string): string {
  if (shareUrl && shareUrl.trim()) {
    try {
      return new URL(shareUrl.trim()).host || GAME_HOST;
    } catch {
      return shareUrl.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '') || GAME_HOST;
    }
  }
  if (typeof window !== 'undefined' && window.location?.host) {
    return window.location.host;
  }
  return GAME_HOST;
}

function resolveShareUrl(shareUrl?: string): string {
  if (shareUrl && shareUrl.trim()) return shareUrl.trim();
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return window.location.origin;
  }
  return `https://${GAME_HOST}`;
}

export function formatVictoryPoster(data: VictoryPosterData) {
  const mode = data.mode ?? 'campaign';
  const stars = Math.min(3, count(data.stars));
  const endlessWave = count(data.endlessWave ?? data.wave);
  const wave = mode === 'endless'
    ? `第 ${endlessWave} 波`
    : data.wave === undefined
      ? '—'
      : `${count(data.wave)}${data.totalWaves ? ` / ${count(data.totalWaves)}` : ''}`;
  const time = data.elapsed === undefined ? '—' : `${count(data.elapsed)}s`;
  const title = mode === 'endless' ? TITLE_ENDLESS : mode === 'weekly' ? TITLE_WEEKLY : TITLE_CAMPAIGN;
  const sealLabel = mode === 'endless' ? '烽火' : mode === 'weekly' ? '封侯' : '大捷';
  const nickname = data.nickname?.trim().slice(0, 20) || '';
  const stats = [
    [mode === 'endless' ? '无尽波次' : '推进波次', wave],
    ['斩敌数', String(count(data.kills))],
    [data.totalCamps === undefined ? '攻占城池' : '拔除敌营', data.totalCamps === undefined
      ? String(count(data.citiesCaptured))
      : `${count(data.citiesCaptured)} / ${count(data.totalCamps)}`],
    [data.elapsed === undefined ? '筑城数' : '作战耗时', data.elapsed === undefined ? String(count(data.towersBuilt)) : time],
    ['综合战力', String(count(data.accountPower))]
  ] as const;
  return {
    mode,
    title,
    sealLabel,
    nickname,
    endlessWave,
    stage: `${data.chapterName} · ${data.stageName}`,
    general: `${data.generalName} · ${data.rankName}`,
    stars,
    wave,
    time,
    stats,
    host: resolveShareHost(data.shareUrl),
    shareUrl: resolveShareUrl(data.shareUrl),
    synergyNames: data.synergies?.slice(0, 4) ?? []
  };
}

export function getVictoryPosterShareText(data: VictoryPosterData): string {
  const details = formatVictoryPoster(data);
  const headline = details.mode === 'endless'
    ? `${details.general} · 坚守第${details.endlessWave}波`
    : `${details.general} · ${details.stars}星`;
  return [
    details.title,
    ...(details.nickname ? [`主公 · ${details.nickname}`] : []),
    details.stage,
    headline,
    details.stats.map(([label, value]) => `${label} ${value}`).join(' · '),
    ...(details.synergyNames.length ? [`传奇羁绊 · ${details.synergyNames.join(' · ')}`] : []),
    details.shareUrl
  ].join('\n');
}

function estimateTextWidth(ctx: CanvasRenderingContext2D, value: string, fontSize: number): number {
  if (typeof ctx.measureText === 'function') {
    const measured = ctx.measureText(value)?.width;
    if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
      return measured;
    }
  }
  return value.length * fontSize * 0.92;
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
    const hasSynergies = details.synergyNames.length > 0;

    const lacquer = ctx.createLinearGradient(0, 0, 720, 1080);
    if (details.mode === 'endless') {
      lacquer.addColorStop(0, '#3a1828');
      lacquer.addColorStop(0.45, '#15141a');
      lacquer.addColorStop(1, '#2a1812');
    } else if (details.mode === 'weekly') {
      lacquer.addColorStop(0, '#2c2214');
      lacquer.addColorStop(0.45, '#171516');
      lacquer.addColorStop(1, '#2c1816');
    } else {
      lacquer.addColorStop(0, '#461f20');
      lacquer.addColorStop(0.42, '#171617');
      lacquer.addColorStop(1, '#271b15');
    }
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

    /** Gilded gold rank medallion for tier >= 5 (#117) */
    const goldMedallion = (x: number, y: number, size: number, label: string, fontSize: number) => {
      ctx.save();
      ctx.translate(x, y);
      const r = size / 2;
      const grad = ctx.createLinearGradient(-r, -r, r, r);
      grad.addColorStop(0, '#fff0b3');
      grad.addColorStop(0.5, '#d4a246');
      grad.addColorStop(1, '#8c5e17');
      if (typeof ctx.arc === 'function' && typeof ctx.fill === 'function') {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#fff3c4';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#6e450c';
        ctx.stroke();
      } else {
        ctx.fillStyle = grad;
        ctx.fillRect(-r, -r, size, size);
        ctx.strokeStyle = '#fff3c4';
        ctx.strokeRect(-r + 3, -r + 3, size - 6, size - 6);
      }
      write(label, 0, 0, fontSize, '#3b2106', size - 10, true);
      ctx.restore();
    };

    write(details.title, 360, 92, 28, gold, 580, true);
    if (details.nickname) {
      write(`主公 · ${details.nickname}`, 360, 132, 22, '#f5d28c', 520, true);
    }
    write(details.stage, 360, details.nickname ? 184 : 177, 45, gold, 580, true);
    seal(360, 290, 124, details.sealLabel, 44);
    if (details.mode === 'endless') {
      write(`无尽烽火 · 坚守第 ${details.endlessWave} 波`, 360, 396, 34, '#ffc967', 560, true);
    } else {
      write('★'.repeat(details.stars) + '☆'.repeat(3 - details.stars), 360, 396, 48, '#ffc967', 350, true);
    }

    // Dynamic centered layout for faction seal + general + golden medallion + long rank titles (#117)
    const rowY = 468;
    const isGoldRank = hasGoldenRankInsignia(data.rankTier ?? 0);
    if (isGoldRank) {
      ctx.font = 'bold 28px "Songti SC", SimSun, "Microsoft YaHei", serif';
      const factionW = 54;
      const medalW = 42;
      const gap = 16;
      const genW = Math.min(180, Math.max(64, estimateTextWidth(ctx, data.generalName, 28)));
      const rankW = Math.min(240, Math.max(64, estimateTextWidth(ctx, data.rankName, 28)));
      const totalW = factionW + gap + genW + gap + medalW + gap + rankW;
      let cursor = 360 - totalW / 2;
      seal(cursor + factionW / 2, rowY, factionW, data.faction, 28);
      cursor += factionW + gap;
      write(data.generalName, cursor + genW / 2, rowY, 28, gold, 180, true);
      cursor += genW + gap;
      goldMedallion(cursor + medalW / 2, rowY, medalW, '爵', 20);
      cursor += medalW + gap;
      write(data.rankName, cursor + rankW / 2, rowY, 28, gold, 240, true);
    } else {
      ctx.font = 'bold 30px "Songti SC", SimSun, "Microsoft YaHei", serif';
      const factionW = 56;
      const gap = 18;
      const textW = Math.min(390, Math.max(140, estimateTextWidth(ctx, details.general, 30)));
      const startX = 360 - (factionW + gap + textW) / 2;
      seal(startX + factionW / 2, rowY, factionW, data.faction, 29);
      write(details.general, startX + factionW + gap + textW / 2, rowY, 30, gold, 390, true);
    }

    details.stats.forEach(([label, value], i) => {
      const x = i === 4 ? 217 : 61 + (i % 2) * 304;
      const y = 528 + Math.floor(i / 2) * 86;
      ctx.fillStyle = '#39291f';
      ctx.fillRect(x, y, 294, 74);
      ctx.strokeStyle = '#916a40';
      ctx.strokeRect(x, y, 294, 74);
      write(label, x + 78, y + 37, 20, ink, 123);
      write(value, x + 204, y + 37, 32, gold, 152, true);
    });

    // Tighten vertical spacing cleanly when no synergies were unlocked (#125)
    const weaponY = hasSynergies ? 802 : 824;
    write(`神兵 · ${data.weaponName}`, 360, weaponY, 23, ink, 580);
    if (hasSynergies) {
      write('传奇羁绊', 360, 854, 21, '#d6a55d', 570, true);
      write(details.synergyNames.join(' · '), 360, 893, 25, gold, 580, true);
    }
    const quoteY = hasSynergies ? 953 : 906;
    const footerY = hasSynergies ? 1013 : 978;
    write(`「${QUOTE}」《孙子兵法》`, 360, quoteY, 21, ink, 580);
    write(`${details.host} · 手机/PC秒开`, 360, footerY, 17, '#cba663', 570);
    const png = canvas.toDataURL('image/png');
    return png.startsWith('data:image/png;base64,') ? png : '';
  } catch {
    return '';
  }
}
