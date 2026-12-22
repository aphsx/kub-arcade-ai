/**
 * The one list of keyboard controls. One key does one job everywhere (town, field, any class).
 * `InputController` reads actions from here, and the HUD, start screen and settings read the labels,
 * so a key is never typed by hand in UI code.
 *
 * Keys are matched by physical position (`KeyboardEvent.code`), so they work with a Thai layout too.
 */
export type KeyAction =
  | 'dash'
  | 'skillQ'
  | 'skillE'
  | 'skillR'
  | 'item1'
  | 'item2'
  | 'item3'
  | 'interact'
  | 'map'
  | 'inventory'
  | 'quests'
  | 'market'
  | 'forge'
  | 'home'
  | 'camera'
  | 'zoomIn'
  | 'zoomOut'
  | 'menu'

const CODE_TO_ACTION: Record<string, KeyAction> = {
  Space: 'dash',
  KeyQ: 'skillQ',
  KeyE: 'skillE',
  KeyR: 'skillR',
  Digit1: 'item1',
  Digit2: 'item2',
  Digit3: 'item3',
  KeyF: 'interact',
  KeyM: 'map',
  Tab: 'map',
  KeyI: 'inventory',
  KeyJ: 'quests',
  KeyB: 'market',
  KeyC: 'forge',
  KeyH: 'home',
  KeyV: 'camera',
  PageUp: 'zoomIn',
  PageDown: 'zoomOut',
  Escape: 'menu',
}

export function getKeyAction(e: KeyboardEvent): KeyAction | null {
  return CODE_TO_ACTION[e.code] ?? null
}

/** Layout-independent name for held keys (`w`, `shift`, ` `, `arrowup`, ...). */
export function getHeldKeyName(e: KeyboardEvent): string {
  if (e.code.startsWith('Key')) return e.code.slice(3).toLowerCase()
  if (e.code === 'Space') return ' '
  if (e.code.startsWith('Shift')) return 'shift'
  return e.key.toLowerCase()
}

/** Short labels for keycaps. */
export const KEY_LABEL = {
  interact: 'F',
  map: 'M',
  inventory: 'I',
  quests: 'J',
  market: 'B',
  home: 'H',
  camera: 'V',
  item1: '1',
  item2: '2',
  item3: '3',
} as const

export interface KeyGuideGroup {
  title: string
  rows: Array<{ keys: string[]; label: string }>
}

/** What Settings > Controls shows. */
export const KEY_GUIDE: KeyGuideGroup[] = [
  {
    title: 'เคลื่อนที่',
    rows: [
      { keys: ['W', 'A', 'S', 'D'], label: 'เดิน' },
      { keys: ['Shift'], label: 'วิ่ง (กดค้าง)' },
      { keys: ['Space'], label: 'พุ่งหลบ' },
    ],
  },
  {
    title: 'ต่อสู้',
    rows: [
      { keys: ['คลิกซ้าย'], label: 'โจมตี' },
      { keys: ['คลิกขวา'], label: 'ท่าหนัก' },
      { keys: ['Q', 'E', 'R'], label: 'สกิล' },
      { keys: ['1', '2', '3'], label: 'ยา / อาหาร / น้ำมันอาวุธ' },
    ],
  },
  {
    title: 'หน้าต่าง',
    rows: [
      { keys: ['I'], label: 'กระเป๋า' },
      { keys: ['M', 'Tab'], label: 'แผนที่' },
      { keys: ['J'], label: 'เควส' },
      { keys: ['B'], label: 'ตลาด KUB' },
      { keys: ['C'], label: 'โรงตีเหล็ก (ในเมือง)' },
      { keys: ['Esc'], label: 'ปิดหน้าต่าง / ตั้งค่า' },
    ],
  },
  {
    title: 'อื่นๆ',
    rows: [
      { keys: ['F'], label: 'คุย / ใช้งานสิ่งใกล้ตัว' },
      { keys: ['H'], label: 'กลับบ้าน (อยู่บ้านแล้ว = เปิดคลัง)' },
      { keys: ['V'], label: 'สลับมุมกล้อง' },
      { keys: ['ล้อเมาส์'], label: 'ซูม' },
    ],
  },
]
