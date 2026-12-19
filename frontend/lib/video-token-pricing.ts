export type VideoResolutionKey = "480p" | "720p" | "1080p" | "2k" | "4k"
export type VideoAspectRatioKey = "16:9" | "9:16" | "4:3" | "3:4" | "1:1" | "21:9"

export type VideoPricingSource = {
  id?: number | string
  channelId?: number
  channelName?: string
  groupName?: string
  modelName?: string
  description?: string
  modelRatio?: number
  pricingJson?: string
  rawJson?: string
}

export type VideoResolutionOfficialPrice = {
  resolution: VideoResolutionKey
  label: string
  /** 官方原价：元 / 百万 token（输入不含视频） */
  officialWithoutVideo: number
  /** 官方原价：元 / 百万 token（输入包含视频） */
  officialWithVideo: number
  hasWithVideo: boolean
}

export type VideoTokenPricingPreset = {
  id: string
  label: string
  note: string
  baseOfficialPrice: number
  resolutions: VideoResolutionOfficialPrice[]
}

export type VideoTokenPricingSourceQuote = {
  label: string
  baseOfficialPrice: number
  discountZhe: number
  resolutions: VideoResolutionOfficialPrice[]
}

export type VideoTokenQuote = {
  tokensPerSecond: number
  outputTokens: number
  inputTokens: number
  totalTokens: number
  discountedUnitPrice: number
  outputPerSecondPrice: number
  totalPrice: number
  effectivePerOutputSecond: number
}

type RawResolutionPrice = {
  resolution?: string
  without_video_ratio?: number
  with_video_ratio?: number
  without_video_configured?: boolean
  with_video_configured?: boolean
}

type RawPricing = {
  doubao_video_output_pricing?: RawResolutionPrice[]
}

type PricingMeta = {
  group_ratio?: number
  group_desc?: string
}

const RESOLUTION_ORDER: VideoResolutionKey[] = ["480p", "720p", "1080p", "2k", "4k"]

export const RESOLUTION_META: Record<
  VideoResolutionKey,
  { label: string; baseWidth: number; baseHeight: number }
> = {
  "480p": { label: "480P", baseWidth: 864, baseHeight: 480 },
  "720p": { label: "720P", baseWidth: 1280, baseHeight: 720 },
  "1080p": { label: "1080P", baseWidth: 1920, baseHeight: 1080 },
  "2k": { label: "2K", baseWidth: 2560, baseHeight: 1440 },
  "4k": { label: "4K", baseWidth: 3840, baseHeight: 2160 },
}

export const ASPECT_RATIOS: Array<{
  key: VideoAspectRatioKey
  label: string
  ratioWidth: number
  ratioHeight: number
}> = [
  { key: "16:9", label: "16:9 横屏", ratioWidth: 16, ratioHeight: 9 },
  { key: "9:16", label: "9:16 竖屏", ratioWidth: 9, ratioHeight: 16 },
  { key: "4:3", label: "4:3", ratioWidth: 4, ratioHeight: 3 },
  { key: "3:4", label: "3:4", ratioWidth: 3, ratioHeight: 4 },
  { key: "1:1", label: "1:1 方形", ratioWidth: 1, ratioHeight: 1 },
  { key: "21:9", label: "21:9 宽屏", ratioWidth: 21, ratioHeight: 9 },
]

/**
 * 火山方舟 Seedance 2.6 系列官方价（元 / 百万 token）。
 * 来源：火山方舟视频生成模型价格快查表 / Seedance-2.6 价格计算器。
 */
export const OFFICIAL_PRESETS: VideoTokenPricingPreset[] = [
  {
    id: "seedance-2.6",
    label: "Seedance 2.6（官方基准）",
    note: "官方价：720P 70/42、1080P 77/46、4K 31/19（不含/含输入视频）",
    baseOfficialPrice: 70,
    resolutions: [
      {
        resolution: "720p",
        label: "720P",
        officialWithoutVideo: 70,
        officialWithVideo: 42,
        hasWithVideo: true,
      },
      {
        resolution: "1080p",
        label: "1080P",
        officialWithoutVideo: 77,
        officialWithVideo: 46,
        hasWithVideo: true,
      },
      {
        resolution: "4k",
        label: "4K",
        officialWithoutVideo: 31,
        officialWithVideo: 19,
        hasWithVideo: true,
      },
    ],
  },
  {
    id: "seedance-2.6-flash",
    label: "Seedance 2.6 Flash（官方基准）",
    note: "官方价：720P 28/17、1080P 25/15（不含/含输入视频），不支持 4K",
    baseOfficialPrice: 28,
    resolutions: [
      {
        resolution: "720p",
        label: "720P",
        officialWithoutVideo: 28,
        officialWithVideo: 17,
        hasWithVideo: true,
      },
      {
        resolution: "1080p",
        label: "1080P",
        officialWithoutVideo: 25,
        officialWithVideo: 15,
        hasWithVideo: true,
      },
    ],
  },
  {
    id: "seedance-2.5",
    label: "Seedance 2.5（官方基准）",
    note: "官方价：480P/720P 70/42、1080P 77/46、4K 31/19（不含/含输入视频）",
    baseOfficialPrice: 70,
    resolutions: [
      { resolution: "480p", label: "480P", officialWithoutVideo: 70, officialWithVideo: 42, hasWithVideo: true },
      { resolution: "720p", label: "720P", officialWithoutVideo: 70, officialWithVideo: 42, hasWithVideo: true },
      { resolution: "1080p", label: "1080P", officialWithoutVideo: 77, officialWithVideo: 46, hasWithVideo: true },
      { resolution: "4k", label: "4K", officialWithoutVideo: 31, officialWithVideo: 19, hasWithVideo: true },
    ],
  },
  {
    id: "seedance-2.5-flash",
    label: "Seedance 2.5 Flash（官方基准）",
    note: "官方价：480P/720P 46/28、1080P 51/31（不含/含输入视频）",
    baseOfficialPrice: 46,
    resolutions: [
      { resolution: "480p", label: "480P", officialWithoutVideo: 46, officialWithVideo: 28, hasWithVideo: true },
      { resolution: "720p", label: "720P", officialWithoutVideo: 46, officialWithVideo: 28, hasWithVideo: true },
      { resolution: "1080p", label: "1080P", officialWithoutVideo: 51, officialWithVideo: 31, hasWithVideo: true },
    ],
  },
  {
    id: "seedance-2.0",
    label: "Seedance 2.0（官方基准）",
    note: "官方价：480P/720P 46/28、1080P 51/31、4K 26/16（不含/含输入视频）",
    baseOfficialPrice: 46,
    resolutions: [
      { resolution: "480p", label: "480P", officialWithoutVideo: 46, officialWithVideo: 28, hasWithVideo: true },
      { resolution: "720p", label: "720P", officialWithoutVideo: 46, officialWithVideo: 28, hasWithVideo: true },
      { resolution: "1080p", label: "1080P", officialWithoutVideo: 51, officialWithVideo: 31, hasWithVideo: true },
      { resolution: "4k", label: "4K", officialWithoutVideo: 26, officialWithVideo: 16, hasWithVideo: true },
    ],
  },
  {
    id: "seedance-2.0-fast",
    label: "Seedance 2.0 Fast（官方基准）",
    note: "官方价：480P/720P 37/22（不含/含输入视频）",
    baseOfficialPrice: 37,
    resolutions: [
      { resolution: "480p", label: "480P", officialWithoutVideo: 37, officialWithVideo: 22, hasWithVideo: true },
      { resolution: "720p", label: "720P", officialWithoutVideo: 37, officialWithVideo: 22, hasWithVideo: true },
    ],
  },
  {
    id: "seedance-2.0-mini",
    label: "Seedance 2.0 Mini（官方基准）",
    note: "官方价：480P/720P 23/14（不含/含输入视频）",
    baseOfficialPrice: 23,
    resolutions: [
      { resolution: "480p", label: "480P", officialWithoutVideo: 23, officialWithVideo: 14, hasWithVideo: true },
      { resolution: "720p", label: "720P", officialWithoutVideo: 23, officialWithVideo: 14, hasWithVideo: true },
    ],
  },
]

function parseJson<T>(value?: string): T | null {
  if (!value) return null
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

function finitePositive(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function allowedByGroup(source: VideoPricingSource, meta: PricingMeta, resolution: VideoResolutionKey) {
  const desc = meta.group_desc || ""
  const groupName = source.groupName || ""
  const only1080 = desc.includes("只支持1080p")
  const has4k = /4k/i.test(desc)
  const only720And1080 = !has4k && desc.includes("只支持720") && desc.includes("1080")
  const no480 =
    groupName.includes("无480p") ||
    desc.includes("无480p") ||
    desc.includes("只支持720&1080&4k")
  if (only1080 && resolution !== "1080p") return false
  if (only720And1080 && resolution !== "720p" && resolution !== "1080p") return false
  if (no480 && resolution === "480p") return false
  return true
}

/**
 * 把模型广场的一行（NewToken / 官转 / 其他兼容上游）解析成官方 token 单价与折扣。
 * NewToken 的 model_ratio × 2 即「官方原价（元 / 百万 token）」，
 * pricing_json.group_ratio 即折扣（0.35 = 3.5 折）。
 */
export function pricingFromSource(source: VideoPricingSource): VideoTokenPricingSourceQuote {
  const meta = parseJson<PricingMeta>(source.pricingJson) ?? {}
  const raw = parseJson<RawPricing>(source.rawJson) ?? {}
  const groupRatio = finitePositive(meta.group_ratio, 1)
  const discountZhe = groupRatio * 10
  const baseOfficialPrice = Number(source.modelRatio ?? 0) * 2
  const rawRows = Array.isArray(raw.doubao_video_output_pricing)
    ? raw.doubao_video_output_pricing
    : []
  const resolutions: VideoResolutionOfficialPrice[] = []

  if (baseOfficialPrice > 0 && rawRows.length > 0) {
    for (const resolution of RESOLUTION_ORDER) {
      if (!allowedByGroup(source, meta, resolution)) continue
      const item = rawRows.find(
        (entry) => (entry.resolution || "").toLowerCase() === resolution,
      )
      if (!item) continue
      const withoutRatio = finitePositive(item.without_video_ratio, 1)
      const withRatio = Number(item.with_video_ratio ?? 0)
      const hasWithVideo =
        item.with_video_configured !== false &&
        Number.isFinite(withRatio) &&
        withRatio > 0
      resolutions.push({
        resolution,
        label: RESOLUTION_META[resolution].label,
        officialWithoutVideo: baseOfficialPrice * withoutRatio,
        officialWithVideo: hasWithVideo ? baseOfficialPrice * withRatio : 0,
        hasWithVideo,
      })
    }
  }

  // 兼容没有 doubao_video_output_pricing 的 token 视频模型：只给基础官方价，分辨率不影响。
  if (!resolutions.length && baseOfficialPrice > 0) {
    for (const resolution of ["720p", "1080p", "4k"] as VideoResolutionKey[]) {
      resolutions.push({
        resolution,
        label: RESOLUTION_META[resolution].label,
        officialWithoutVideo: baseOfficialPrice,
        officialWithVideo: 0,
        hasWithVideo: false,
      })
    }
  }

  return {
    label: source.modelName || "当前模型",
    baseOfficialPrice,
    discountZhe,
    resolutions,
  }
}

export function presetToQuote(preset: VideoTokenPricingPreset): VideoTokenPricingSourceQuote {
  return {
    label: preset.label,
    baseOfficialPrice: preset.baseOfficialPrice,
    discountZhe: 10,
    resolutions: preset.resolutions.map((item) => ({ ...item })),
  }
}

/**
 * 宽高：16:9 / 9:16 用标准分辨率；其他比例按 16:9 像素面积等效换算（偶数取整）。
 * 计算结果允许在界面上手动改宽高。
 */
export function dimensionsFor(
  resolution: VideoResolutionKey,
  aspect: VideoAspectRatioKey,
): { width: number; height: number } {
  const base = RESOLUTION_META[resolution]
  if (aspect === "16:9") return { width: base.baseWidth, height: base.baseHeight }
  if (aspect === "9:16") return { width: base.baseHeight, height: base.baseWidth }
  const aspectMeta = ASPECT_RATIOS.find((item) => item.key === aspect) ?? ASPECT_RATIOS[0]
  const ratio = aspectMeta.ratioWidth / aspectMeta.ratioHeight
  const area = base.baseWidth * base.baseHeight
  const roundEven = (value: number) => Math.max(2, Math.round(value / 2) * 2)
  const width = roundEven(Math.sqrt(area * ratio))
  const height = roundEven(width / ratio)
  return { width, height }
}

export function tokensPerSecondOf(width: number, height: number, fps = 24): number {
  if (!(width > 0) || !(height > 0) || !(fps > 0)) return 0
  return (width * height * fps) / 1024
}

/**
 * 火山方舟官方公式：
 * tokens = (输入视频时长 + 输出视频时长) × 输出视频宽 × 高 × 帧率 / 1024。
 * 这里同时给出「纯输出增量秒价」与「含输入视频每条总价」。
 */
export function quoteVideoTokenPrice(input: {
  width: number
  height: number
  fps?: number
  outputSeconds: number
  inputSeconds?: number
  officialUnitPrice: number
  discountZhe: number
}): VideoTokenQuote | null {
  const fps = input.fps ?? 24
  const tokensPerSecond = tokensPerSecondOf(input.width, input.height, fps)
  if (
    !(tokensPerSecond > 0) ||
    !(input.outputSeconds > 0) ||
    !(input.officialUnitPrice > 0) ||
    !(input.discountZhe > 0)
  ) {
    return null
  }
  const inputSeconds = Math.max(0, input.inputSeconds ?? 0)
  const discountedUnitPrice = (input.officialUnitPrice * input.discountZhe) / 10
  const outputTokens = tokensPerSecond * input.outputSeconds
  const inputTokens = tokensPerSecond * inputSeconds
  const totalTokens = outputTokens + inputTokens
  const outputPerSecondPrice = (discountedUnitPrice * tokensPerSecond) / 1_000_000
  const totalPrice = (discountedUnitPrice * totalTokens) / 1_000_000
  return {
    tokensPerSecond,
    outputTokens,
    inputTokens,
    totalTokens,
    discountedUnitPrice,
    outputPerSecondPrice,
    totalPrice,
    effectivePerOutputSecond: totalPrice / input.outputSeconds,
  }
}

export function formatTokens(value: number): string {
  if (!Number.isFinite(value)) return "-"
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(value)
}

export function formatYuan(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "-"
  return `¥${value.toFixed(digits)}`
}

export function formatCompactNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return ""
  return Number(value.toFixed(digits)).toString()
}