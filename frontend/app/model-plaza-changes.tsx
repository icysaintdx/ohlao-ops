import { useEffect, useRef, useState } from "react"
import { Activity, ArrowDownRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, History, RefreshCw, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState, ErrorAlert } from "@/components/ui/state-feedback"
import { useQuery } from "@/lib/queries"
import { cn } from "@/lib/utils"
import { compareChange, type Change, type Difference } from "./model-plaza-diff"

const kinds: Record<string, string> = {
  price_changed: "价格调整", params_changed: "参数变化", group_added: "新增分组",
  group_removed: "移除分组", model_added: "新增模型", model_removed: "移除模型",
}
const statuses = { ok: "采集成功", failed: "采集失败", incomplete: "采集不完整" }
type Source = {
  channel_id: number; channel_name: string; status: keyof typeof statuses
  checked_at: string; last_success_at: string | null
}
type HistoryPage = { items: Change[]; sources: Source[]; page: number; limit: number; total: number }

function time(value: string | null) {
  if (!value || value.startsWith("0001-") || !Number.isFinite(Date.parse(value))) return "暂无记录"
  return new Date(value).toLocaleString("zh-CN", { hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
}

const columns = "lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_1fr_1fr_0.8fr_7rem_1rem] lg:items-center lg:gap-4"
const detailColumns = "grid grid-cols-[1fr_1fr_0.9fr] items-center gap-2 lg:grid-cols-[2fr_1fr_1fr_0.9fr]"

function Values({ diff }: { diff: Difference }) {
  if (diff.digest) return <span className="col-span-3 text-muted-foreground">{diff.label}已变更</span>
  const up = diff.trend?.startsWith("+") || diff.trend === "上调"
  const Arrow = up ? ArrowUpRight : ArrowDownRight
  return <>
    <span className="text-muted-foreground">{diff.before}</span>
    <span className="font-semibold">{diff.after}</span>
    {diff.trend ? (
      <span className={cn("flex items-center gap-1 font-medium", up ? "text-destructive" : "text-success")}>
        <Arrow className="size-4 shrink-0" />{diff.trend}
      </span>
    ) : <span className="text-muted-foreground">–</span>}
  </>
}

function ChangeRow({ item }: { item: Change }) {
  const [expanded, setExpanded] = useState(false)
  const entries = compareChange(item)
  const added = item.kind.endsWith("_added")
  const membership = added || item.kind.endsWith("_removed")
  const name = item.model_name || item.group_name || "未命名分组"
  const main: Difference | undefined = membership ? { label: item.model_name ? "模型收录" : "分组收录", before: added ? "未收录" : "已收录", after: added ? "已收录" : "已移除" } : entries[0]
  const stamp = time(item.changed_at)
  return (
    <article className="text-sm tabular-nums [overflow-wrap:anywhere]">
      <button type="button" aria-expanded={expanded} aria-label={`${expanded ? "收起" : "展开"}${name}详情`} onClick={() => setExpanded(!expanded)}
        className={cn(columns, "relative block w-full cursor-pointer px-4 py-4 text-left hover:bg-muted/40 focus-visible:outline-offset-[-3px] lg:px-6", expanded && "bg-muted/50")}>
        <span className="flex min-w-0 flex-col gap-1 pr-24 lg:pr-0">
          <strong className="font-semibold">{name}</strong>
          <span className="text-xs text-muted-foreground">{item.channel_name || `渠道 ${item.channel_id}`}{item.model_name && ` / ${item.group_name || "未分组"}`}</span>
        </span>
        <span className="my-3 flex min-w-0 items-center gap-2 lg:my-0 lg:flex-col lg:items-start lg:gap-1">
          <span className="font-medium">{kinds[item.kind]}</span>
          {!membership && <span className="text-xs text-muted-foreground">{main?.digest ? `${entries.length} 项` : main?.label}{!main?.digest && entries.length > 1 && ` 等 ${entries.length} 项`}</span>}
        </span>
        <span className="grid grid-cols-3 gap-2 text-xs text-muted-foreground lg:hidden"><span>变更前</span><span>变更后</span><span>涨跌幅</span></span>
        <span className="mt-1 grid grid-cols-3 gap-2 lg:contents">
          {main ? <Values diff={main} /> : <span className="col-span-3">暂无可比较值</span>}
        </span>
        <time dateTime={item.changed_at} title={stamp} className="absolute right-10 top-4 text-right text-xs text-muted-foreground lg:static lg:text-left">
          <span className="block">{stamp.split(" ")[0]}</span>{stamp.split(" ")[1]}
        </time>
        <ChevronDown className={cn("absolute right-3 top-5 size-4 text-muted-foreground lg:static", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="border-l-2 border-primary bg-muted/30 px-4 pb-4 pt-2 lg:px-8">
          <div className="mb-2 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
            <span>变更明细 · 渠道 #{item.channel_id} · 快照 #{item.snapshot_id}</span><span>{stamp}</span>
          </div>
          <div className={cn(detailColumns, "border-b py-2 text-xs text-muted-foreground")}>
            <span className="hidden lg:block">项目</span><span>变更前</span><span>变更后</span><span>涨跌幅</span>
          </div>
          {entries.map((entry, index) => (
            <div key={index} className={cn(detailColumns, "border-b py-2 last:border-0")}>
              {entry.digest ? <span className="col-span-full">{entry.label}已变更</span> : <>
                <span className="col-span-full font-medium lg:col-span-1">{entry.label}</span><Values diff={entry} />
              </>}
            </div>
          ))}
          {!entries.length && <p className="py-2 text-muted-foreground">没有其他字段变化</p>}
        </div>
      )}
    </article>
  )
}

function Sources({ sources }: { sources: Source[] }) {
  if (!sources.length) return <EmptyState title="暂无采集记录" />
  return <div className="divide-y">
    {[...sources].sort((left, right) => Number(left.status === "ok") - Number(right.status === "ok")).map((source) => (
      <div key={source.channel_id} className="grid grid-cols-2 items-center gap-3 px-4 py-4 text-sm sm:grid-cols-4 sm:px-6">
        <span className="break-all font-medium">{source.channel_name} <small className="text-muted-foreground">#{source.channel_id}</small></span>
        <span className={cn("flex items-center gap-2", source.status === "ok" ? "text-success" : "text-destructive")}>
          {source.status === "ok" ? <Activity className="size-4" /> : <TriangleAlert className="size-4" />}{statuses[source.status]}
        </span>
        <span><span className="block text-xs text-muted-foreground">最近检查</span>{time(source.checked_at)}</span>
        <span><span className="block text-xs text-muted-foreground">上次成功</span>{time(source.last_success_at)}</span>
      </div>
    ))}
  </div>
}

type HistoryProps = { channelID: string; channels: { id: number; name: string }[]; revision: number }

export function ModelPlazaChanges({ channelID, channels, revision }: HistoryProps) {
  const [channel, setChannel] = useState(channelID)
  const [kind, setKind] = useState("")
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({ page: String(page), limit: "50" })
  if (channel) params.set("channel_id", channel)
  if (kind) params.set("kind", kind)
  const { data, error, fetching, refetch } = useQuery<HistoryPage>(`/ohlao/upstream-models/changes?${params}`, { staleTimeMs: 60000 })
  const previous = useRef(revision)
  useEffect(() => {
    if (previous.current === revision) return
    previous.current = revision
    void refetch().catch(() => undefined)
  }, [revision, refetch])
  const refresh = () => void refetch().catch(() => undefined)
  const sources = data?.sources ?? []
  const problems = sources.filter((source) => source.status !== "ok").length
  const options = new Map(channels.map(({ id, name }) => [String(id), name]))
  for (const source of sources) options.set(String(source.channel_id), source.channel_name)
  if (channel && !options.has(channel)) options.set(channel, `渠道 ${channel}`)
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.limit || 50)))
  const filterStyle = "h-9 min-w-0 rounded-md border bg-background px-2 text-sm sm:w-44"
  const feedback = error ? (
    <div className="p-4"><ErrorAlert title="变化记录加载失败" message="暂时无法获取最新数据" onRetry={refresh} retrying={fetching} /></div>
  ) : !data ? <p role="status" className="p-8 text-center text-sm text-muted-foreground">正在加载…</p> : null
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <History className="size-4" />查看变化
          {error ? <TriangleAlert aria-label="加载失败" className="size-4 text-destructive" /> : problems > 0 && (
            <span className="flex items-center gap-1 text-destructive" title={`${problems} 个渠道采集异常`}><TriangleAlert className="size-3.5" />{problems}</span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex h-[94dvh] flex-col gap-0 overflow-hidden p-0 sm:h-[min(86dvh,820px)] sm:max-w-[min(1180px,96vw)] sm:p-0">
        <DialogTitle className="px-4 pt-5 sm:px-6">模型变化</DialogTitle>
        <DialogDescription className="sr-only">上游模型价格、参数与收录记录及渠道采集状态</DialogDescription>
        <Tabs defaultValue="history" className="flex min-h-0 flex-1 flex-col gap-0">
          <div className="flex items-center justify-between border-b px-4 py-3 sm:px-6">
            <TabsList>
              <TabsTrigger value="history">变化记录</TabsTrigger>
              <TabsTrigger value="sources">采集状态{problems > 0 && <span className="ml-1 text-destructive">{problems} 异常</span>}</TabsTrigger>
            </TabsList>
            <Button variant="ghost" size="sm" aria-label="刷新记录" title="刷新记录" disabled={fetching} onClick={refresh}>
              <RefreshCw className={cn("size-4", fetching && "animate-spin")} /><span className="hidden sm:inline">刷新</span>
            </Button>
          </div>
          <TabsContent value="history" className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <div className="grid grid-cols-2 gap-2 border-b px-4 py-3 sm:flex sm:px-6">
              <select aria-label="变化渠道" className={filterStyle} value={channel} onChange={(event) => { setChannel(event.target.value); setPage(1) }}>
                <option value="">全部渠道</option>
                {Array.from(options, ([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
              <select aria-label="变化类型" className={filterStyle} value={kind} onChange={(event) => { setKind(event.target.value); setPage(1) }}>
                <option value="">全部类型</option>
                {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            <div key={params.toString()} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {feedback ?? (data?.items.length ? <>
                <div className={cn(columns, "sticky top-0 z-10 hidden border-b bg-muted px-6 py-3 text-xs font-medium text-muted-foreground")}>
                  <span>模型 / 渠道与分组</span><span>变化类型</span><span>变更前</span><span>变更后</span><span>涨跌幅</span><span>变更时间</span>
                </div>
                <div className="divide-y">{data.items.map((item) => <ChangeRow key={item.id} item={item} />)}</div>
              </> : <EmptyState title="暂无变化记录" description={channel || kind ? "当前筛选条件下没有记录" : "尚未记录到模型变化"} />)}
            </div>
            <footer className="flex items-center justify-between border-t px-4 py-3 text-sm tabular-nums sm:px-6">
              <span className="text-muted-foreground">{data && !error && `共 ${data.total} 条`}</span>
              <div className="flex items-center gap-3">
                <Button size="sm" variant="outline" title="上一页" aria-label="上一页" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
                {page} / {data && !error ? pages : "–"}
                <Button size="sm" variant="outline" title="下一页" aria-label="下一页" disabled={page >= pages || !!error} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
              </div>
            </footer>
          </TabsContent>
          <TabsContent value="sources" className="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {feedback ?? <Sources sources={sources} />}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
