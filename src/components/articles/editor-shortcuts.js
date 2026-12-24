const macPattern = /mac|ip(?:hone|od|ad)/i;
const asciiAlnumPattern = /^[a-z\d]$/i;

const isMac = () => {
  const platform =
    typeof navigator === 'undefined'
      ? ''
      : (navigator.userAgentData?.platform ?? navigator.platform ?? '');
  return macPattern.test(platform);
};

export const SHORTCUTS = {
  paragraph: 'Mod+Alt+0',
  'heading-1': 'Mod+Alt+1',
  'heading-2': 'Mod+Alt+2',
  'heading-3': 'Mod+Alt+3',
  'heading-4': 'Mod+Alt+4',
  'heading-5': 'Mod+Alt+5',
  'heading-6': 'Mod+Alt+6',
  bold: 'Mod+B',
  italic: 'Mod+I',
  strikethrough: 'Mod+Alt+X',
  code: 'Mod+E',
  'bullet-list': 'Mod+Alt+8',
  'ordered-list': 'Mod+Alt+7',
  link: 'Mod+K',
  table: 'Mod+Alt+J',
  'code-block': 'Mod+Alt+C',
  quote: 'Mod+Shift+B',
  hr: 'Mod+Alt+R',
  image: 'Mod+Alt+P',
  gallery: 'Mod+Alt+G',
  embed: 'Mod+Alt+Y',
  verse: 'Mod+Alt+V',
  mode: 'Mod+Alt+M',
  help: 'F1',
  save: 'Mod+S',
  'move-list-up': 'Alt+Shift+ArrowUp',
  'move-list-down': 'Alt+Shift+ArrowDown',
};

const keyDisplay = {
  ArrowUp: '↑',
  ArrowDown: '↓',
};

const keyCodeFor = (key) => {
  if (/^[a-z]$/i.test(key)) {
    return `Key${key.toUpperCase()}`;
  }
  if (/^\d$/.test(key)) {
    return `Digit${key}`;
  }
  return null;
};

const parseShortcut = (spec) => {
  const parts = spec.split('+');
  const key = parts.at(-1);
  return {
    mod: parts.includes('Mod'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
    key,
    code: keyCodeFor(key),
  };
};

const parsedShortcuts = new Map(
  Object.entries(SHORTCUTS).map(([key, spec]) => [key, parseShortcut(spec)]),
);

export function formatShortcut(keyOrSpec) {
  const spec = SHORTCUTS[keyOrSpec] ?? keyOrSpec;
  const mac = isMac();
  return spec
    .split('+')
    .map((part) => {
      if (part === 'Mod') {
        return mac ? 'Cmd' : 'Ctrl';
      }
      if (part === 'Alt') {
        return mac ? 'Option' : 'Alt';
      }
      return keyDisplay[part] ?? part;
    })
    .join('+');
}

export function shortcutTitle(label, key) {
  const spec = SHORTCUTS[key];
  return spec ? `${label} (${formatShortcut(spec)})` : label;
}

export function matchesShortcut(event, keyOrSpec) {
  if (!event || event.isComposing || event.getModifierState?.('AltGraph')) {
    return false;
  }
  const spec = parsedShortcuts.get(keyOrSpec) ?? parseShortcut(keyOrSpec);
  const mac = isMac();
  const hasMod = mac ? Boolean(event.metaKey) : Boolean(event.ctrlKey);
  const hasOtherMod = mac ? Boolean(event.ctrlKey) : Boolean(event.metaKey);
  if (
    hasMod !== spec.mod ||
    hasOtherMod ||
    Boolean(event.altKey) !== spec.alt ||
    Boolean(event.shiftKey) !== spec.shift
  ) {
    return false;
  }
  const eventKey = event.key ?? '';
  if (eventKey.toLowerCase() === spec.key.toLowerCase()) {
    return true;
  }
  return Boolean(spec.code && !asciiAlnumPattern.test(eventKey) && event.code === spec.code);
}
