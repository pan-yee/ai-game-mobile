const BATTLE_HOTKEYS: Readonly<Record<string, string>> = {
  Space: 'btn-pause',
  KeyM: 'btn-auto-battle',
  KeyR: 'btn-grand-siege',
  KeyF: 'btn-counter-attack'
};

export function isBattleTypingTarget(tagName?: string, editable = false): boolean {
  return editable || /^(INPUT|TEXTAREA|SELECT)$/i.test(tagName ?? '');
}

export function getBattleHotkeyButton(code: string, repeat: boolean): string | undefined {
  return !repeat && Object.hasOwn(BATTLE_HOTKEYS, code) ? BATTLE_HOTKEYS[code] : undefined;
}
