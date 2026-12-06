const BATTLE_HOTKEYS: Readonly<Record<string, string>> = {
  Space: 'btn-pause',
  KeyM: 'btn-auto-battle',
  KeyR: 'btn-grand-siege',
  KeyF: 'btn-counter-attack'
};

export const BATTLE_HOTKEY_LEGEND: ReadonlyArray<{ readonly key: string; readonly label: string }> = [
  { key: 'WASD / 方向键', label: '策马移动主公' },
  { key: 'Q', label: '施放主公无双大招' },
  { key: 'E', label: '触发战场机关（滚石/水闸/战鼓）' },
  { key: '1 / 2 / 3', label: '施展三十六计 / 攻守兵法' },
  { key: 'R', label: '调遣攻城大军' },
  { key: 'F', label: '切换调兵总攻 / 回防' },
  { key: 'M', label: '切换自动作战 / 手动指挥' },
  { key: 'Space', label: '暂停 / 恢复战斗菜单' },
  { key: 'Esc', label: '关闭弹窗 / 地基面板' }
];

export function isBattleTypingTarget(tagName?: string, editable = false): boolean {
  return editable || /^(INPUT|TEXTAREA|SELECT)$/i.test(tagName ?? '');
}

export function getBattleHotkeyButton(code: string, repeat: boolean): string | undefined {
  return !repeat && Object.hasOwn(BATTLE_HOTKEYS, code) ? BATTLE_HOTKEYS[code] : undefined;
}
