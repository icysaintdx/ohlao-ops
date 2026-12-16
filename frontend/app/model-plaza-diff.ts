const labels: Record<string, string> = {
  group_name: "分组名称", group_id: "分组编号", category: "模型类型", platform: "平台", vendor: "厂商",
  description: "模型描述", endpoints: "接口地址", parameters: "参数规则", billing_expr: "计费表达式",
  billing_mode: "计费方式", billing_kind: "计费类型", quota_type: "配额类型", unit: "计费单位",
  model_ratio: "模型倍率", group_ratio: "分组倍率", completion_ratio: "补全倍率", rate_multiplier: "费率倍率",
  input_price: "输入价格", output_price: "输出价格", per_request_price: "按次价格", model_price: "模型价格",
  cache_read_price: "缓存读取价格", cache_write_price: "缓存写入价格", unit_price: "单价", unit_price_fen: "单价（分）",
  price: "价格", params: "参数", tiers: "价格档位", intervals: "计价区间", resolution_prices: "分辨率单价",
  input_resolution_prices: "输入分辨率单价", resolution_unit_price_fen: "分辨率单价（分）",
  reference_unit_price: "参考素材单价", reference_unit_price_fen: "参考素材单价（分）",
  reference_supported: "参考素材支持", reference_limits: "参考素材限制", supported_sizes: "可用尺寸",
  resolution: "分辨率", resolutions: "可用分辨率", ratios: "画面比例", duration_seconds: "时长（秒）",
  min_duration: "最短时长", max_duration: "最长时长", supported_durations: "可用时长",
  prompt_max_length: "提示词长度上限", max_tokens: "最大令牌数", context_length: "上下文长度",
  peak_rate_enabled: "峰时计价", peak_start: "峰时开始", peak_end: "峰时结束", peak_rate_multiplier: "峰时倍率",
  image_rate_independent: "图片独立计价", video_rate_independent: "视频独立计价",
  image_rate_multiplier: "图片倍率", video_rate_multiplier: "视频倍率", long_context_threshold: "长上下文阈值",
  long_context_input_price: "长上下文输入价", long_context_output_price: "长上下文输出价",
  long_context_pricing_enabled: "长上下文计价", billing_usage_schema: "用量规则", retail_schedule: "零售价格表",
  doubao_video_output_pricing: "视频输出计价", request_price_units: "请求计价单位", request_price_display_unit: "显示单位",
}

type Fields = Record<string, unknown>
export type Change = {
  id: number; channel_id: number; channel_name: string; group_name: string; model_name: string
  kind: string; before: Fields | null; after: Fields | null; changed_at: string; snapshot_id: number
}
export type Difference = { label: string; before?: string; after?: string; trend?: string; digest?: boolean }

function display(value: unknown): string {
  if (value === undefined) return "无"
  if (value === null) return "未设置"
  if (value === "") return "空值"
  if (typeof value === "boolean") return value ? "开启" : "关闭"
  if (Array.isArray(value)) return value.map(display).join("、") || "无"
  if (typeof value === "object") return "已配置"
  return String(value)
}

function trend(before: unknown, after: unknown) {
  if (typeof before !== "number" || typeof after !== "number" || before === after) return
  if (before === 0) return after > 0 ? "上调" : "下调"
  const percent = Math.abs((after - before) / before * 100)
  const amount = percent < 0.01 ? "<0.01" : Number(percent.toFixed(2)).toLocaleString("zh-CN")
  return `${after > before ? "+" : "−"}${amount}%`
}

function nested(value: unknown): value is Fields {
  return !!value && typeof value === "object" && (!Array.isArray(value) || value.some((entry) => typeof entry === "object"))
}

export function compareChange(item: Change) {
  const before = item.before ?? {}
  const after = item.after ?? {}
  const comparable = item.kind === "price_changed" && ["unit", "billing_kind", "billing_mode", "quota_type", "request_price_display_unit"]
    .every((key) => before[key] === after[key])
  const result: Difference[] = []
  function visit(left: Fields, right: Fields, prefix = "", price = false) {
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
      const prev = left[key]
      const next = right[key]
      if (prev === next) continue
      const field = key.replace(/_sha256$/i, "")
      const title = labels[field] ?? (/^\d+$/.test(field) && (Array.isArray(left) || Array.isArray(right)) ? `第 ${Number(field) + 1} 档` : field)
      const label = prefix + title
      const numericPrice = price || /price|_ratio$|_multiplier$|^tiers$/.test(field)
      if (key !== field) {
        result.push({ label, digest: true })
      } else if (nested(prev) || nested(next)) {
        visit(nested(prev) ? prev : {}, nested(next) ? next : {}, `${label} · `, numericPrice)
      } else if (display(prev) !== display(next)) {
        result.push({ label, before: display(prev), after: display(next), trend: comparable && numericPrice ? trend(prev, next) : undefined })
      }
    }
  }
  visit(before, after)
  const rank = (entry: Difference) => entry.trend ? 0 : entry.digest ? 2 : 1
  return result.sort((left, right) => rank(left) - rank(right))
}
