import { useEffect, useMemo, useRef, useState } from "react"
import { Calculator, Copy, ExternalLink, Link2, RotateCcw } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { apiFetch } from "@/lib/api"
import { cn } from "@/lib/utils"
import {
  ASPECT_RATIOS,
  OFFICIAL_PRESETS,
  dimensionsFor,
  formatCompactNumber,
  formatTokens,
  formatYuan,
  presetToQuote,
  pricingFromSource,
  quoteVideoTokenPrice,
  tokensPerSecondOf,
  type VideoAspectRatioKey,
  type VideoPricingSource,
  type VideoResolutionKey,
  type VideoResolutionOfficialPrice,
} from "@/lib/video-token-pricing"

type CalculatorDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  source?: VideoPricingSource | null
  initialChannelId?: string
  initialGroup?: string
  initialKeyword?: string
}

type FormState = {
  presetId: string
  label: string
  context: string
  discount: string
  official: string
  resolutions: VideoResolutionOfficialPrice[]
  resolution: VideoResolutionKey
  withVideo: boolean
  aspect: VideoAspectRatioKey
  width: string
  height: string
  fps: string
  outputSeconds: string
  inputSeconds: string
}

type ApiCatalogRow = {
  ID: number
  ChannelID: number
  ChannelName?: string
  GroupName?: string
  ModelName?: string
  ModelRatio?: number
  PricingJSON?: string
  RawJSON?: string
}

type LinkedRow = VideoPricingSource & {
  id: number | string
  channelId?: number
  channelName: string
  groupName: string
  modelName: string
}

const OFFICIAL_TABLE_URL =
  "https://bytedance.larkoffice.com/wiki/FXaYwxzJ5i5Zdik32ipcWzt7nxd?table=tblheIYDXXwYM43b&view=vew2CR2JYM"
const CALCULATOR_26_URL =
  "https://bytedance.larkoffice.com/share/base/form/shrcntRVrgBH95WNFYUSxxHhPnd"
const CALCULATOR_25_URL =
  "https://bytedance.larkoffice.com/share/base/form/shrcnhVCMxKxcwW1QML5r9u8nvh"

function buildInitialState(source?: VideoPricingSource | null): FormState {
  const fallbackPreset = OFFICIAL_PRESETS[0]
  const parsed = source ? pricingFromSource(source) : presetToQuote(fallbackPreset)
  const resolutions = parsed.resolutions.length
    ? parsed.resolutions
    : fallbackPreset.resolutions.map((item) => ({ ...item }))
  const first =
    resolutions.find((item) => item.resolution === "720p") ??
    resolutions.find((item) => item.resolution === "1080p") ??
    resolutions[0]
  const dims = dimensionsFor(first.resolution, "16:9")
  const context = source
    ? [source.channelName, source.groupName, source.modelName].filter(Boolean).join(" · ")
    : "官方基准价（Seedance 2.6）"
  return {
    presetId: source ? "source" : fallbackPreset.id,
    label: parsed.label,
    context,
    discount: source ? formatCompactNumber(parsed.discountZhe) : "3.5",
    official: formatCompactNumber(first.officialWithoutVideo),
    resolutions,
    resolution: first.resolution,
    withVideo: false,
    aspect: "16:9",
    width: String(dims.width),
    height: String(dims.height),
    fps: "24",
    outputSeconds: "5",
    inputSeconds: "5",
  }
}

function linkedRowOf(raw: ApiCatalogRow): LinkedRow {
  return {
    id: raw.ID,
    channelId: raw.ChannelID,
    channelName: raw.ChannelName || `渠道 #${raw.ChannelID}`,
    groupName: raw.GroupName || "",
    modelName: raw.ModelName || "",
    modelRatio: Number(raw.ModelRatio) || 0,
    pricingJson: raw.PricingJSON || "",
    rawJson: raw.RawJSON || "",
  }
}

function linkedRowOfSource(source: VideoPricingSource): LinkedRow {
  return {
    id: source.id ?? `${source.channelName || ""}|${source.groupName || ""}|${source.modelName || ""}`,
    channelId: source.channelId,
    channelName: source.channelName || "当前渠道",
    groupName: source.groupName || "",
    modelName: source.modelName || "",
    modelRatio: Number(source.modelRatio) || 0,
    pricingJson: source.pricingJson || "",
    rawJson: source.rawJson || "",
  }
}

function channelKeyOf(row: Pick<LinkedRow, "channelId" | "channelName">): string {
  return row.channelId ? String(row.channelId) : `name:${row.channelName}`
}

function modelKeyOf(row: LinkedRow): string {
  return String(row.id)
}

function officialText(row: VideoResolutionOfficialPrice, withVideo: boolean): string {
  if (withVideo) {
    return row.hasWithVideo ? formatYuan(row.officialWithVideo, 2) : "未配置"
  }
  return formatYuan(row.officialWithoutVideo, 2)
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b, "zh-CN"))
}

function preferredGroup(groups: string[]): string {
  if (!groups.length) return ""
  const favorite = groups.find((name) => name.includes("3.5折") && !name.includes("无480p"))
  return favorite || groups.find((name) => name.includes("3.5折")) || groups[0]
}

function preferredModel(rows: LinkedRow[]): LinkedRow | null {
  if (!rows.length) return null
  const sorted = [...rows].sort((a, b) => a.modelName.localeCompare(b.modelName, "zh-CN"))
  return (
    sorted.find((row) => /seedance-2-6(?!-flash)/i.test(row.modelName)) ||
    sorted.find((row) => /seedance-2-5(?!-flash)/i.test(row.modelName)) ||
    sorted.find((row) => /seedance/i.test(row.modelName)) ||
    sorted[0]
  )
}

function pickInitialRow(
  rows: LinkedRow[],
  ctx: { initialChannelId?: string; initialGroup?: string; initialKeyword?: string },
): LinkedRow | null {
  if (!rows.length) return null
  let pool = rows

  const channelId = (ctx.initialChannelId || "").trim()
  if (channelId) {
    const matched = pool.filter((row) => String(row.channelId ?? "") === channelId)
    if (matched.length) pool = matched
  }

  if (pool.some((row) => channelKeyOf(row) !== channelKeyOf(pool[0]))) {
    const newToken = pool.filter((row) => row.channelName.toLowerCase() === "newtoken")
    const targetKey = newToken.length ? channelKeyOf(newToken[0]) : channelKeyOf(pool[0])
    pool = pool.filter((row) => channelKeyOf(row) === targetKey)
  }

  const group = (ctx.initialGroup || "").trim()
  if (group) {
    const matched = pool.filter((row) => row.groupName === group)
    if (matched.length) pool = matched
  }

  if (pool.some((row) => row.groupName !== pool[0].groupName)) {
    const targetGroup = preferredGroup(uniqueSorted(pool.map((row) => row.groupName)))
    pool = pool.filter((row) => row.groupName === targetGroup)
  }

  const keyword = (ctx.initialKeyword || "").trim().toLowerCase()
  if (keyword) {
    const matched = pool.filter((row) => row.modelName.toLowerCase().includes(keyword))
    if (matched.length) pool = matched
  }

  return preferredModel(pool)
}

function keepDisplayPrefs(next: FormState, prev: FormState): FormState {
  const aspect = prev.aspect || "16:9"
  const dims = dimensionsFor(next.resolution, aspect)
  return {
    ...next,
    aspect,
    width: String(dims.width),
    height: String(dims.height),
    fps: prev.fps || "24",
    outputSeconds: prev.outputSeconds || "5",
    inputSeconds: prev.inputSeconds || "5",
  }
}

export function VideoTokenCalculatorDialog({
  open,
  onOpenChange,
  source,
  initialChannelId,
  initialGroup,
  initialKeyword,
}: CalculatorDialogProps) {
  const [form, setForm] = useState<FormState>(() => buildInitialState(source))
  const [mode, setMode] = useState<"linked" | "preset">("linked")
  const [catalog, setCatalog] = useState<LinkedRow[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [selectedChannel, setSelectedChannel] = useState("")
  const [selectedGroup, setSelectedGroup] = useState("")
  const [selectedModel, setSelectedModel] = useState("")
  const autoLinkedRef = useRef(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    autoLinkedRef.current = false
    setMode("linked")
    setCatalogError(null)
    setCatalogLoading(true)
    setForm(buildInitialState(source))
    if (source) {
      setSelectedChannel(channelKeyOf(linkedRowOfSource(source)))
      setSelectedGroup(source.groupName || "")
      setSelectedModel(String(source.id ?? ""))
    } else {
      setSelectedChannel("")
      setSelectedGroup("")
      setSelectedModel("")
    }

    apiFetch<{ items: ApiCatalogRow[]; total: number }>(
      "/ohlao/upstream-models?category=video&billing=token&limit=2000",
    )
      .then((res) => {
        if (cancelled) return
        setCatalog((res.items ?? []).map(linkedRowOf))
      })
      .catch((err) => {
        if (cancelled) return
        setCatalog([])
        setCatalogError(err instanceof Error ? err.message : "加载渠道 Token 视频模型失败")
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, source])

  const linkedRows = useMemo(() => {
    if (!source) return catalog
    const extra = linkedRowOfSource(source)
    const key = modelKeyOf(extra)
    return catalog.some((row) => modelKeyOf(row) === key) ? catalog : [extra, ...catalog]
  }, [catalog, source])

  const channels = useMemo(() => {
    const map = new Map<string, { key: string; name: string; count: number }>()
    for (const row of linkedRows) {
      const key = channelKeyOf(row)
      const current = map.get(key)
      if (current) current.count += 1
      else map.set(key, { key, name: row.channelName, count: 1 })
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))
  }, [linkedRows])

  const groups = useMemo(() => {
    const rows = linkedRows.filter((row) => channelKeyOf(row) === selectedChannel)
    const map = new Map<string, number>()
    for (const row of rows) {
      map.set(row.groupName, (map.get(row.groupName) ?? 0) + 1)
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], "zh-CN"))
  }, [linkedRows, selectedChannel])

  const models = useMemo(() => {
    const rows = linkedRows.filter(
      (row) =>
        channelKeyOf(row) === selectedChannel &&
        (!selectedGroup || row.groupName === selectedGroup),
    )
    const dedup = new Map<string, LinkedRow>()
    for (const row of rows) {
      const key = modelKeyOf(row)
      if (!dedup.has(key)) dedup.set(key, row)
    }
    return Array.from(dedup.values()).sort((a, b) =>
      a.modelName.localeCompare(b.modelName, "zh-CN"),
    )
  }, [linkedRows, selectedChannel, selectedGroup])

  useEffect(() => {
    if (!open || source || catalogLoading || autoLinkedRef.current || !linkedRows.length) return
    autoLinkedRef.current = true
    const row = pickInitialRow(linkedRows, {
      initialChannelId,
      initialGroup,
      initialKeyword,
    })
    if (!row) return
    setSelectedChannel(channelKeyOf(row))
    setSelectedGroup(row.groupName)
    setSelectedModel(modelKeyOf(row))
    setForm((prev) => keepDisplayPrefs(buildInitialState(row), prev))
  }, [open, source, catalogLoading, linkedRows, initialChannelId, initialGroup, initialKeyword])

  const currentRow =
    form.resolutions.find((item) => item.resolution === form.resolution) ??
    form.resolutions[0]
  const currentHasWithVideo = Boolean(
    currentRow?.hasWithVideo && currentRow.officialWithVideo > 0,
  )
  const withVideo = form.withVideo && currentHasWithVideo

  const discountNum = Number(form.discount)
  const officialNum = Number(form.official)
  const fpsNum = Number(form.fps)
  const widthNum = Number(form.width)
  const heightNum = Number(form.height)
  const outputSecondsNum = Number(form.outputSeconds)
  const inputSecondsNum = withVideo ? Math.max(0, Number(form.inputSeconds) || 0) : 0

  const quote = useMemo(
    () =>
      quoteVideoTokenPrice({
        width: widthNum,
        height: heightNum,
        fps: fpsNum,
        outputSeconds: outputSecondsNum,
        inputSeconds: inputSecondsNum,
        officialUnitPrice: officialNum,
        discountZhe: discountNum,
      }),
    [
      widthNum,
      heightNum,
      fpsNum,
      outputSecondsNum,
      inputSecondsNum,
      officialNum,
      discountNum,
    ],
  )

  const quickRows = useMemo(() => {
    if (!(discountNum > 0) || !(fpsNum > 0)) return []
    return form.resolutions.map((row) => {
      const dims = dimensionsFor(row.resolution, form.aspect)
      const tokensPerSecond = tokensPerSecondOf(dims.width, dims.height, fpsNum)
      const discountedWithout = (row.officialWithoutVideo * discountNum) / 10
      const discountedWith = row.hasWithVideo
        ? (row.officialWithVideo * discountNum) / 10
        : 0
      const perSecondWithout = (discountedWithout * tokensPerSecond) / 1_000_000
      const perSecondWith = discountedWith
        ? (discountedWith * tokensPerSecond) / 1_000_000
        : 0
      return {
        row,
        tokensPerSecond,
        discountedWithout,
        discountedWith,
        perSecondWithout,
        perSecondWith,
        clipWithout: outputSecondsNum > 0 ? perSecondWithout * outputSecondsNum : 0,
      }
    })
  }, [form.resolutions, form.aspect, discountNum, fpsNum, outputSecondsNum])

  const inputVideoCost = quote ? quote.outputPerSecondPrice * inputSecondsNum : 0
  const outputVideoCost = quote ? quote.outputPerSecondPrice * outputSecondsNum : 0

  function applyLinkedRow(row: LinkedRow) {
    setForm((prev) => keepDisplayPrefs(buildInitialState(row), prev))
  }

  function applyPreset(presetId: string) {
    const preset = OFFICIAL_PRESETS.find((item) => item.id === presetId)
    if (!preset) return
    const parsed = presetToQuote(preset)
    const resolutions = parsed.resolutions
    const first =
      resolutions.find((item) => item.resolution === "720p") ??
      resolutions.find((item) => item.resolution === "1080p") ??
      resolutions[0]
    setForm((prev) => {
      const aspect = prev.aspect || "16:9"
      const dims = dimensionsFor(first.resolution, aspect)
      return {
        ...prev,
        presetId: preset.id,
        label: preset.label,
        context: `官方基准价 · ${preset.label}`,
        resolutions,
        resolution: first.resolution,
        withVideo: false,
        official: formatCompactNumber(first.officialWithoutVideo),
        aspect,
        width: String(dims.width),
        height: String(dims.height),
        discount: prev.discount || "3.5",
      }
    })
  }

  function selectChannel(nextChannel: string) {
    setSelectedChannel(nextChannel)
    const channelRows = linkedRows.filter((row) => channelKeyOf(row) === nextChannel)
    const nextGroups = uniqueSorted(channelRows.map((row) => row.groupName))
    const nextGroup =
      nextGroups.find((name) => name === initialGroup) || preferredGroup(nextGroups)
    setSelectedGroup(nextGroup)
    const groupRows = channelRows.filter((row) => row.groupName === nextGroup)
    const nextRow = preferredModel(groupRows)
    if (nextRow) {
      setSelectedModel(modelKeyOf(nextRow))
      applyLinkedRow(nextRow)
    } else {
      setSelectedModel("")
    }
  }

  function selectGroup(nextGroup: string) {
    setSelectedGroup(nextGroup)
    const groupRows = linkedRows.filter(
      (row) =>
        channelKeyOf(row) === selectedChannel &&
        (!nextGroup || row.groupName === nextGroup),
    )
    const nextRow = preferredModel(groupRows)
    if (nextRow) {
      setSelectedModel(modelKeyOf(nextRow))
      applyLinkedRow(nextRow)
    } else {
      setSelectedModel("")
    }
  }

  function selectModel(nextModel: string) {
    setSelectedModel(nextModel)
    const row = linkedRows.find((item) => modelKeyOf(item) === nextModel)
    if (row) applyLinkedRow(row)
  }

  function switchMode(nextMode: "linked" | "preset") {
    if (nextMode === mode) return
    setMode(nextMode)
    if (nextMode === "preset") {
      applyPreset(form.presetId === "source" ? OFFICIAL_PRESETS[0].id : form.presetId)
      return
    }
    const current =
      linkedRows.find((row) => modelKeyOf(row) === selectedModel) ||
      linkedRows.find(
        (row) =>
          channelKeyOf(row) === selectedChannel && row.groupName === selectedGroup,
      ) ||
      pickInitialRow(linkedRows, { initialChannelId, initialGroup, initialKeyword })
    if (current) {
      setSelectedChannel(channelKeyOf(current))
      setSelectedGroup(current.groupName)
      setSelectedModel(modelKeyOf(current))
      setForm((prev) => keepDisplayPrefs(buildInitialState(current), prev))
    } else if (catalogError) {
      setMode("preset")
    }
  }

  function handleResolutionChange(resolution: VideoResolutionKey) {
    const nextRow = form.resolutions.find((item) => item.resolution === resolution)
    if (!nextRow) return
    const nextWithVideo = Boolean(
      form.withVideo && nextRow.hasWithVideo && nextRow.officialWithVideo > 0,
    )
    const dims = dimensionsFor(resolution, form.aspect)
    setForm((prev) => ({
      ...prev,
      resolution,
      withVideo: nextWithVideo,
      official: formatCompactNumber(
        nextWithVideo ? nextRow.officialWithVideo : nextRow.officialWithoutVideo,
      ),
      width: String(dims.width),
      height: String(dims.height),
    }))
  }

  function handleWithVideoChange(next: boolean) {
    if (next && !currentHasWithVideo) return
    if (!currentRow) return
    setForm((prev) => ({
      ...prev,
      withVideo: next,
      official: formatCompactNumber(
        next ? currentRow.officialWithVideo : currentRow.officialWithoutVideo,
      ),
    }))
  }

  function handleAspectChange(aspect: VideoAspectRatioKey) {
    const dims = dimensionsFor(form.resolution, aspect)
    setForm((prev) => ({
      ...prev,
      aspect,
      width: String(dims.width),
      height: String(dims.height),
    }))
  }

  async function copyQuote() {
    if (!quote || !currentRow) return
    const text = [
      `${form.label}${form.context ? `（${form.context}）` : ""}`,
      `${currentRow.label} · ${form.aspect} · ${form.width}×${form.height} · ${form.fps}fps`,
      `官方 ${officialText(currentRow, withVideo)} / 百万 token × ${form.discount} 折 = ${formatYuan(quote.discountedUnitPrice, 2)} / 百万 token`,
      `输出 ${formatYuan(quote.outputPerSecondPrice, 4)}/秒`,
      withVideo
        ? [
            `含 ${inputSecondsNum}s 参考视频 + ${outputSecondsNum}s 输出：总价 ${formatYuan(quote.totalPrice, 4)}`,
            `参考视频每秒 ${formatYuan(quote.outputPerSecondPrice, 4)}；参考视频合计 ${formatYuan(inputVideoCost, 4)}`,
            `输出视频每秒 ${formatYuan(quote.outputPerSecondPrice, 4)}；输出视频合计 ${formatYuan(outputVideoCost, 4)}`,
            `把参考视频费用摊到输出每秒 ${formatYuan(quote.effectivePerOutputSecond, 4)}`,
          ].join("\n")
        : `${outputSecondsNum}s 每条：${formatYuan(quote.totalPrice, 4)}`,
    ].join("\n")
    try {
      await navigator.clipboard.writeText(text)
      toast.success("已复制秒价")
    } catch {
      toast.error("复制失败，请手动选择文本复制")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[1080px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5" />
            Token 转秒价计算器
          </DialogTitle>
          <DialogDescription>
            直接关联我们的渠道 / 分组 / 模型，也可以切到官方预设价：
            <span className="font-medium text-foreground">
              tokens =（输入视频时长 + 输出时长）× 宽 × 高 × 帧率 / 1024
            </span>
            ；NewToken 官方原价 = 模型倍率 × 2，group_ratio 即折扣。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 rounded-md border bg-muted/30 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border bg-background p-0.5 text-xs">
              <button
                type="button"
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  mode === "linked"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => switchMode("linked")}
              >
                关联渠道/分组/模型
              </button>
              <button
                type="button"
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  mode === "preset"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => switchMode("preset")}
              >
                官方预设价（2.0–2.6）
              </button>
            </div>
            {mode === "linked" ? (
              <Badge variant="secondary" className="gap-1">
                <Link2 className="h-3 w-3" />
                {form.context}
              </Badge>
            ) : (
              <Badge variant="secondary">官方基准价 · 折扣可调</Badge>
            )}
            {catalogLoading && mode === "linked" ? (
              <span className="text-xs text-muted-foreground">加载渠道模型…</span>
            ) : null}
            {catalogError && mode === "linked" ? (
              <span className="text-xs text-warning" title={catalogError}>
                模型列表加载失败，可切到「官方预设价」或重开弹窗重试
              </span>
            ) : null}
          </div>

          {mode === "linked" ? (
            <div className="grid gap-2 md:grid-cols-3">
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                渠道
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal text-foreground"
                  value={selectedChannel}
                  disabled={catalogLoading && !linkedRows.length}
                  onChange={(event) => selectChannel(event.target.value)}
                >
                  {!selectedChannel ? <option value="">请选择渠道</option> : null}
                  {channels.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.name}（{item.count}）
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                分组
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal text-foreground"
                  value={selectedGroup}
                  disabled={!selectedChannel || (catalogLoading && !groups.length)}
                  onChange={(event) => selectGroup(event.target.value)}
                >
                  {!selectedGroup ? <option value="">请选择分组</option> : null}
                  {groups.map(([name, count]) => (
                    <option key={name} value={name}>
                      {name}（{count}）
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                模型（仅 Token 视频）
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal text-foreground"
                  value={selectedModel}
                  disabled={!selectedGroup || (catalogLoading && !models.length)}
                  onChange={(event) => selectModel(event.target.value)}
                >
                  {!selectedModel ? <option value="">请选择模型</option> : null}
                  {models.map((row) => (
                    <option key={modelKeyOf(row)} value={modelKeyOf(row)}>
                      {row.modelName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              <label htmlFor="official-preset-select">官方型号预设</label>
              <select
                id="official-preset-select"
                className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal text-foreground"
                value={form.presetId}
                onChange={(event) => applyPreset(event.target.value)}
              >
                {OFFICIAL_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <span className="font-normal text-[11px] text-muted-foreground">
                {OFFICIAL_PRESETS.find((item) => item.id === form.presetId)?.note}
              </span>
            </div>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          <div className="space-y-3 rounded-md border p-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                官方单价（元 / 百万 token）
                <Input
                  inputMode="decimal"
                  value={form.official}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, official: event.target.value }))
                  }
                />
                <span className="font-normal text-[11px] text-muted-foreground">
                  {withVideo ? "含输入视频的官方价" : "不含输入视频的官方价"}，可手动校正
                </span>
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                折扣（折）
                <Input
                  inputMode="decimal"
                  value={form.discount}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, discount: event.target.value }))
                  }
                />
                <span className="font-normal text-[11px] text-muted-foreground">
                  3.5 = 官方原价 × 35%；group_ratio 0.35 = 3.5 折
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                分辨率
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal text-foreground"
                  value={form.resolution}
                  onChange={(event) =>
                    handleResolutionChange(event.target.value as VideoResolutionKey)
                  }
                >
                  {form.resolutions.map((row) => (
                    <option key={row.resolution} value={row.resolution}>
                      {row.label}（官方 {formatYuan(row.officialWithoutVideo, 0)}
                      {row.hasWithVideo ? ` / ${formatYuan(row.officialWithVideo, 0)}` : ""}）
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                输入是否包含视频
                <div className="grid h-9 grid-cols-2 gap-1 rounded-md border bg-muted/40 p-1">
                  <button
                    type="button"
                    className={cn(
                      "rounded px-2 text-xs font-medium transition-colors",
                      !withVideo
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => handleWithVideoChange(false)}
                  >
                    不含输入视频
                  </button>
                  <button
                    type="button"
                    disabled={!currentHasWithVideo}
                    title={currentHasWithVideo ? undefined : "当前行未配置含输入视频的官方价"}
                    className={cn(
                      "rounded px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                      withVideo
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => handleWithVideoChange(true)}
                  >
                    含输入视频
                  </button>
                </div>
                <span className="font-normal text-[11px] text-muted-foreground">
                  {currentHasWithVideo
                    ? "含参考视频时官方单价通常更低，但会多算输入 token"
                    : "当前分辨率未配置含输入视频的官方价"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                宽高比
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal text-foreground"
                  value={form.aspect}
                  onChange={(event) =>
                    handleAspectChange(event.target.value as VideoAspectRatioKey)
                  }
                >
                  {ASPECT_RATIOS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                帧率（fps）
                <Input
                  inputMode="decimal"
                  value={form.fps}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, fps: event.target.value }))
                  }
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                输出宽（像素）
                <Input
                  inputMode="numeric"
                  value={form.width}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, width: event.target.value }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                输出高（像素）
                <Input
                  inputMode="numeric"
                  value={form.height}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, height: event.target.value }))
                  }
                />
                <span className="font-normal text-[11px] text-muted-foreground">
                  16:9 / 9:16 为标准像素；其他比例按面积折算，可手动改
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                输出时长（秒）
                <Input
                  inputMode="decimal"
                  value={form.outputSeconds}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, outputSeconds: event.target.value }))
                  }
                />
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
                输入视频时长（秒）
                <Input
                  inputMode="decimal"
                  disabled={!withVideo}
                  value={form.inputSeconds}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, inputSeconds: event.target.value }))
                  }
                />
                <span className="font-normal text-[11px] text-muted-foreground">
                  仅「含输入视频」时参与 token 总量
                </span>
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="rounded-md border bg-muted/20 p-3">
              <div className="text-xs font-medium text-muted-foreground">
                输出每秒成本（纯输出 token）
              </div>
              {quote ? (
                <>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl font-semibold tracking-tight text-foreground">
                      {formatYuan(quote.outputPerSecondPrice, 4)}
                    </span>
                    <span className="text-sm text-muted-foreground">/ 秒</span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    官方 {officialText(currentRow, withVideo)} / 百万 token × {form.discount} 折 ={" "}
                    <span className="font-medium text-foreground">
                      {formatYuan(quote.discountedUnitPrice, 2)} / 百万 token
                    </span>
                  </div>
                </>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">
                  请填写有效的官方单价、折扣、宽高与时长。
                </div>
              )}
            </div>

            <div className="grid gap-2 rounded-md border p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">当前规格</span>
                <span className="text-right font-medium text-foreground">
                  {currentRow?.label ?? "-"} · {form.aspect} · {form.width}×{form.height} ·{" "}
                  {form.fps}fps
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">每秒 token 数</span>
                <span className="font-medium text-foreground">
                  {quote ? formatTokens(quote.tokensPerSecond) : "-"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {outputSecondsNum > 0 ? `${outputSecondsNum} 秒输出 token` : "输出 token"}
                </span>
                <span className="font-medium text-foreground">
                  {quote ? formatTokens(quote.outputTokens) : "-"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t pt-2">
                <span className="text-muted-foreground">
                  {withVideo ? "含输入视频每条总价" : `${outputSecondsNum || "-"} 秒每条`}
                </span>
                <span className="text-base font-semibold text-foreground">
                  {quote ? formatYuan(quote.totalPrice, 4) : "-"}
                </span>
              </div>
              {withVideo && quote ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {inputSecondsNum}s 参考视频 → 输入 token
                    </span>
                    <span className="font-medium text-foreground">
                      {formatTokens(quote.inputTokens)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">参考视频每秒（输入）</span>
                    <span className="font-medium text-foreground">
                      {formatYuan(quote.outputPerSecondPrice, 4)} / 秒
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">输出视频每秒</span>
                    <span className="font-medium text-foreground">
                      {formatYuan(quote.outputPerSecondPrice, 4)} / 秒
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      参考视频合计（{inputSecondsNum}s）
                    </span>
                    <span className="font-medium text-foreground">
                      {formatYuan(inputVideoCost, 4)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      输出视频合计（{outputSecondsNum}s）
                    </span>
                    <span className="font-medium text-foreground">
                      {formatYuan(outputVideoCost, 4)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">把参考视频费用摊到输出每秒</span>
                    <span className="font-medium text-foreground">
                      {formatYuan(quote.effectivePerOutputSecond, 4)} / 秒
                    </span>
                  </div>
                </>
              ) : null}
            </div>

            {withVideo ? (
              <p className="text-[11px] leading-4 text-muted-foreground">
                含参考视频时，整次请求（输入 token + 输出 token）按「含输入视频」较低单价计费，所以参考视频和输出视频每秒单价相同；
                「把参考视频费用摊到输出每秒」=（参考视频合计 + 输出视频合计）÷ 输出时长。
                火山方舟官方另有「最低 token 用量」保底，本计算器按公式估算，未叠加保底，最终以 API 返回的 usage.completion_tokens 为准。
              </p>
            ) : null}

            <div className="mt-auto flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={() => void copyQuote()} disabled={!quote}>
                <Copy className="h-3.5 w-3.5" />
                复制当前秒价
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (mode === "linked" && selectedModel) {
                    const row = linkedRows.find((item) => modelKeyOf(item) === selectedModel)
                    if (row) {
                      setForm((prev) => keepDisplayPrefs(buildInitialState(row), prev))
                      return
                    }
                  }
                  if (mode === "preset") {
                    applyPreset(form.presetId === "source" ? OFFICIAL_PRESETS[0].id : form.presetId)
                    return
                  }
                  autoLinkedRef.current = false
                  setForm(buildInitialState(source))
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置
              </Button>
            </div>
          </div>
        </div>

        {quickRows.length ? (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="text-xs font-semibold text-foreground">各分辨率速查</div>
              <div className="text-[11px] text-muted-foreground">
                按当前 {form.discount || "-"} 折、{form.aspect}、{form.fps || "-"}fps、每条{" "}
                {form.outputSeconds || "-"} 秒计算（每条列不含输入视频）
              </div>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">分辨率</th>
                    <th className="px-2 py-1.5 font-medium">官方原价（元/百万）</th>
                    <th className="px-2 py-1.5 font-medium">折后 token 单价</th>
                    <th className="px-2 py-1.5 text-right font-medium">每秒 Token</th>
                    <th className="px-2 py-1.5 text-right font-medium">输出 ¥/秒</th>
                    <th className="px-2 py-1.5 text-right font-medium">
                      {form.outputSeconds || "N"} 秒每条
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {quickRows.map((item) => {
                    const selected = item.row.resolution === form.resolution
                    return (
                      <tr
                        key={item.row.resolution}
                        className={cn(
                          "border-t align-top",
                          selected && "bg-primary/5 font-medium",
                        )}
                      >
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {item.row.label}
                          {selected ? (
                            <Badge variant="secondary" className="ml-1.5 px-1.5 py-0 text-[10px]">
                              当前
                            </Badge>
                          ) : null}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {formatYuan(item.row.officialWithoutVideo, 2)}
                          {item.row.hasWithVideo ? (
                            <span className="text-muted-foreground">
                              {" "}
                              / 含 {formatYuan(item.row.officialWithVideo, 2)}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {formatYuan(item.discountedWithout, 2)}
                          {item.row.hasWithVideo ? (
                            <span className="text-muted-foreground">
                              {" "}
                              / 含 {formatYuan(item.discountedWith, 2)}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          {formatTokens(item.tokensPerSecond)}
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          <span className="font-semibold text-success">
                            {formatYuan(item.perSecondWithout, 4)}
                          </span>
                          {item.perSecondWith > 0 ? (
                            <span className="text-muted-foreground">
                              {" "}
                              / 含 {formatYuan(item.perSecondWith, 4)}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          {item.clipWithout > 0 ? formatYuan(item.clipWithout, 4) : "-"}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5 text-[11px] leading-4 text-muted-foreground">
          <p>
            计费口径：输出秒价 = 折后 token 单价 ×（宽 × 高 × 帧率 / 1024）/ 1,000,000；
            每条总价 = 折后 token 单价 × 总 token / 1,000,000。模型行里的「不含/含参考视频」
            对应官方价格快查表的两档单价。
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <a
              className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
              href={OFFICIAL_TABLE_URL}
              target="_blank"
              rel="noreferrer"
            >
              官方价格快查表 <ExternalLink className="h-3 w-3" />
            </a>
            <a
              className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
              href={CALCULATOR_26_URL}
              target="_blank"
              rel="noreferrer"
            >
              Seedance 2.6 官方计算器 <ExternalLink className="h-3 w-3" />
            </a>
            <a
              className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
              href={CALCULATOR_25_URL}
              target="_blank"
              rel="noreferrer"
            >
              Seedance 2.5 官方计算器 <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}