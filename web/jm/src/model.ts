// Data model, ported from the Android version. Values are stored by code (e.g. "POLO").

export type Slot = 'TOP' | 'BOTTOM' | 'SHOES' | 'LAYER' | 'NONE'

export interface Opt<C extends string = string> { code: C; label: string }

const o = <C extends string>(code: C, label: string): Opt<C> => ({ code, label })

export const TYPES = [
  { ...o('POLO', 'Polo'), slot: 'TOP' as Slot },
  { ...o('TEE', 'Tee'), slot: 'TOP' as Slot },
  { ...o('SHIRT', 'Dress shirt'), slot: 'TOP' as Slot },
  { ...o('PANT', 'Pants'), slot: 'BOTTOM' as Slot },
  { ...o('SHORT', 'Shorts'), slot: 'BOTTOM' as Slot },
  { ...o('LAYER', 'Layer'), slot: 'LAYER' as Slot },
  { ...o('SUIT', 'Suit'), slot: 'NONE' as Slot },
  { ...o('SHOE', 'Shoes'), slot: 'SHOES' as Slot },
  { ...o('SWIM', 'Swim'), slot: 'NONE' as Slot },
  { ...o('WORKOUT', 'Workout'), slot: 'NONE' as Slot },
  { ...o('ACCESSORY', 'Accessory'), slot: 'NONE' as Slot },
] as const
export type ItemType = (typeof TYPES)[number]['code']

export const OCCASIONS = [o('EXEC', 'Meetings'), o('WFH', 'Work'), o('FAMILY', 'Weekend'), o('DATE', 'Date'), o('BEACH', 'Beach'), o('ACTIVE', 'Active')] as const
export type Occasion = (typeof OCCASIONS)[number]['code']

export const WEIGHTS = [o('LIGHT', 'Lightweight'), o('MID', 'Midweight'), o('HEAVY', 'Heavyweight')] as const
export type Weight = (typeof WEIGHTS)[number]['code']

export const FORMALITIES = [o('CASUAL', 'Casual'), o('SMART', 'Smart casual'), o('BUSINESS', 'Business')] as const
export type Formality = (typeof FORMALITIES)[number]['code']

export const COLORS = [
  { ...o('OLIVE', 'Olive'), swatch: '#6B6B3A', core: true, accent: false },
  { ...o('STONE', 'Stone'), swatch: '#C9BBA0', core: true, accent: false },
  { ...o('CREAM', 'Cream'), swatch: '#EDE3CF', core: true, accent: false },
  { ...o('TOBACCO', 'Tobacco'), swatch: '#8A5A2B', core: true, accent: false },
  { ...o('CAMEL', 'Camel'), swatch: '#B98A55', core: true, accent: false },
  { ...o('NAVY', 'Navy'), swatch: '#22304F', core: true, accent: false },
  { ...o('ESPRESSO', 'Espresso'), swatch: '#4A3222', core: true, accent: false },
  { ...o('DENIM', 'Denim'), swatch: '#2F3E5C', core: true, accent: false },
  { ...o('WHITE', 'White'), swatch: '#F8F7F3', core: true, accent: false },
  { ...o('GREY', 'Grey'), swatch: '#9A9DA1', core: true, accent: false },
  { ...o('CHARCOAL', 'Charcoal'), swatch: '#3D4046', core: true, accent: false },
  { ...o('BLACK', 'Black'), swatch: '#1C1C1C', core: true, accent: false },
  { ...o('LIGHT_BLUE', 'Light blue'), swatch: '#A9C1DC', core: true, accent: false },
  { ...o('BLUE', 'Blue'), swatch: '#2F5FA8', core: false, accent: true },
  { ...o('RED', 'Red'), swatch: '#B3282D', core: false, accent: true },
  { ...o('PINK', 'Pink'), swatch: '#E0A9AE', core: false, accent: true },
  { ...o('RUST', 'Rust'), swatch: '#A0482A', core: false, accent: true },
  { ...o('BURGUNDY', 'Burgundy'), swatch: '#6E2B33', core: false, accent: true },
  { ...o('FOREST', 'Forest'), swatch: '#2F4A36', core: false, accent: true },
  { ...o('OTHER', 'Other'), swatch: '#A3A8AE', core: false, accent: false },
] as const
export type ColorFamily = (typeof COLORS)[number]['code']

export const PATTERNS = [o('SOLID', 'Solid'), o('TEXTURE', 'Texture'), o('STRIPE', 'Stripe'), o('CHECK', 'Check'), o('PRINT', 'Print')] as const
export type Pattern = (typeof PATTERNS)[number]['code']

export const FABRICS = [
  o('COTTON', 'Cotton'), o('POLYESTER', 'Polyester'), o('NYLON', 'Nylon'), o('ELASTANE', 'Elastane'), o('WOOL', 'Wool'),
  o('LINEN', 'Linen'), o('VISCOSE', 'Viscose'), o('LEATHER', 'Leather'), o('SUEDE', 'Suede'), o('OTHER', 'Other'),
] as const
export type Fabric = (typeof FABRICS)[number]['code']

export const SEASONS = [o('YEAR_ROUND', 'Year-round'), o('SUMMER', 'Summer'), o('WINTER', 'Winter')] as const
export type Season = (typeof SEASONS)[number]['code']

export const FITS = [o('TRIM', 'Trim'), o('TAILORED', 'Tailored'), o('REGULAR', 'Regular'), o('RELAXED', 'Relaxed')] as const
export type Fit = (typeof FITS)[number]['code']

export const CONDITIONS = [o('GOOD', 'Good'), o('FADING', 'Fading'), o('WORN', 'Worn')] as const
export type Condition = (typeof CONDITIONS)[number]['code']

export const STATUSES = [o('ACTIVE', 'Active'), o('DONATED', 'Donated')] as const
export type Status = (typeof STATUSES)[number]['code']

export interface Item {
  id: string
  name: string
  type: ItemType
  contexts: Occasion[]
  weight?: Weight
  formality?: Formality
  colorFamily?: ColorFamily
  pattern?: Pattern
  fabrics: Fabric[]
  season?: Season
  fit?: Fit
  hero: boolean
  paletteFail: boolean
  failReason?: string
  condition: Condition
  /** What the photo showed when it was judged too worn, e.g. "frayed collar". */
  wornNote?: string
  /** Worn out, but its note is waiting for a free week. The higher, the worse. */
  wearWaiting?: number
  /** The day Today first told him it is too worn. Cleared once he has dealt with it. */
  notedOn?: string
  status: Status
  brand?: string
  exactColor?: string
  blend?: string
  size?: string
  care?: string
  /** Number of label photos stored for this item. */
  labels?: number
  notes?: string
  hasPhoto: boolean
  photoRev?: number
  added: string
  lastWorn?: string
  eligibleDaysUnworn: number
  donatedOn?: string
  /** Closet check: "Keep" until this review date. */
  keptUntil?: string
  /** Latest fit check result, e.g. "Loose · Nov 2026". */
  fitNote?: string
}

export interface PrevValue { lastWorn?: string; eligibleDaysUnworn: number }

export interface HistoryEntry {
  date: string
  topId: string
  bottomId: string
  shoeId: string
  layerId?: string
  occasion: Occasion
  source: string
  prev: Record<string, PrevValue>
}

export interface Outfit { topId: string; bottomId: string; shoeId: string; layerId?: string }

export const outfitIds = (o: Outfit): string[] => [o.topId, o.bottomId, o.shoeId, ...(o.layerId ? [o.layerId] : [])]

export interface SwapRecord { topId: string; bottomId: string; date: string }

export interface TodayPick {
  date: string
  occasion: Occasion
  outfits: Outfit[]
  index: number
  note: string
  shown?: Outfit
  skipped: Partial<Record<Slot, string[]>>
  condKey?: string
}

export interface Prefs {
  swaps: SwapRecord[]
  blockedCombos: SwapRecord[]
  snoozes: Record<string, string>
  lastEligibilityDate?: string
  occasionOverride: Record<string, Occasion>
  todayPick?: TodayPick
  closetFilters: Record<string, string[]>
  closetSort: string
  lastBackup?: string
  backupSnoozeUntil?: string
  checkSnoozeUntil?: string
  reviewsDone?: string[]
  tonight?: { date: string; text: string }
  /** Days a "too worn" note was shown, so there are never more than the week allows. */
  wornAlerts?: string[]
  /** Shopping suggestions put off, until this date. */
  shopHide?: Record<string, string>
}

export interface ReviewEntry { date: string; type: 'closet_check' | 'big_review' | 'fit_check'; itemId?: string; action: 'keep' | 'donate' | 'replace' | 'fit' | 'note'; notes?: string }

export interface FitEntry { date: string; weightLb?: number; waistIn?: number }

export interface Profile {
  updated?: string
  heightFt?: number; heightIn?: number; weightLb?: number
  build?: string; torso?: string
  chest?: number; waist?: number; inseam?: number; neck?: number; sleeve?: number
  shirtSize?: string; poloSize?: string; teeSize?: string; pantSize?: string; shortSize?: string; shoeSize?: string
  fitOverall: string; pantBreak: string; rise: string
  colorSeason: string; coreColors: string[]; accentColors: string[]; avoidColors: string[]; blackRule: boolean
  styleWords: string[]; hardNos: string[]
  neverIron: boolean; noDryCleanCasual: boolean
  fabricUse: string[]; fabricReject: string[]
  brands1: string[]; brands2: string[]; brands3: string[]
  lifeMix: Record<'WFH' | 'FAMILY' | 'ACTIVE' | 'EXEC' | 'DATE', number>
  location: { name: string; lat: number; lon: number; country?: string }
  /** The most to spend on one piece, by type, in local dollars. */
  budget: Record<ItemType, number>
  fitHistory: FitEntry[]
  /** What a good fit means for him, in words. */
  fitNotes: string[]
  /** Fields filled from starter notes that he hasn't checked yet. */
  unconfirmed?: string[]
}

/** Good quality without designer prices. Changed in Profile, Budget. */
export const defaultBudget = (): Record<ItemType, number> => ({
  POLO: 80, TEE: 45, SHIRT: 100, PANT: 140, SHORT: 80, LAYER: 180, SUIT: 500, SHOE: 180, SWIM: 70, WORKOUT: 60, ACCESSORY: 60,
})

/** A blank start: nothing is assumed about the owner. Everything is filled in from Profile. */
export const defaultProfile = (): Profile => ({
  fitOverall: 'Regular', pantBreak: 'Slight', rise: 'Mid',
  colorSeason: '', coreColors: [], accentColors: [], avoidColors: [], blackRule: false,
  styleWords: [], hardNos: [],
  neverIron: false, noDryCleanCasual: false,
  fabricUse: [], fabricReject: [],
  brands1: [], brands2: [], brands3: [],
  lifeMix: { WFH: 45, FAMILY: 35, ACTIVE: 10, EXEC: 5, DATE: 5 },
  location: { name: '', lat: 0, lon: 0 },
  fitHistory: [], fitNotes: [],
  budget: defaultBudget(),
})

/** True once the owner has said which colors suit them. Until then no garment is "off palette". */
export const hasPalette = (p: Profile) => p.coreColors.length > 0

export interface AppData { v: 1; items: Item[]; history: HistoryEntry[]; prefs: Prefs; profile?: Profile; reviews?: ReviewEntry[] }

/** Profile with defaults filled in for any missing field. */
export const profileOf = (d: AppData): Profile => ({ ...defaultProfile(), ...(d.profile ?? {}), budget: { ...defaultBudget(), ...(d.profile?.budget ?? {}) } })

export const emptyPrefs = (): Prefs => ({ swaps: [], blockedCombos: [], snoozes: {}, occasionOverride: {}, closetFilters: {}, closetSort: 'TYPE' })
export const emptyData = (): AppData => ({ v: 1, items: [], history: [], prefs: emptyPrefs() })

const TYPE_BY = Object.fromEntries(TYPES.map((t) => [t.code, t]))
export const slotOf = (t: ItemType): Slot => TYPE_BY[t].slot
export const typeLabel = (t: ItemType): string => TYPE_BY[t].label
export const COLOR_BY = Object.fromEntries(COLORS.map((c) => [c.code, c])) as Record<ColorFamily, (typeof COLORS)[number]>

export const labelOf = (opts: readonly Opt[], code?: string): string => opts.find((x) => x.code === code)?.label ?? ''
