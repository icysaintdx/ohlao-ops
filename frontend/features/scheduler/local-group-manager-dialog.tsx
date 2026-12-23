"use client"

import { useEffect, useState } from "react"
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { apiFetch } from "@/lib/api"

interface LocalGroup {
  id: number
  name: string
  description?: string
  platform?: string
  rate_multiplier: number
  status?: string
}

interface LocalGroupManagerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged?: () => void | Promise<void>
}

interface GroupDraft {
  id?: number
  name: string
  description: string
  platform: string
  rate_multiplier: string
  status: string
}

const EMPTY_DRAFT: GroupDraft = {
  name: "",
  description: "",
  platform: "openai",
  rate_multiplier: "1",
  status: "active",
}

export function LocalGroupManagerDialog({ open, onOpenChange, onChanged }: LocalGroupManagerDialogProps) {
  const [groups, setGroups] = useState<LocalGroup[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingID, setDeletingID] = useState<number | null>(null)
  const [draft, setDraft] = useState<GroupDraft>(EMPTY_DRAFT)

  async function loadGroups() {
    setLoading(true)
    try {
      const rows = await apiFetch<LocalGroup[]>("/ohlao/groups")
      setGroups(Array.isArray(rows) ? rows : [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "读取本地分组失败")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (open) void loadGroups()
  }, [open])

  async function saveGroup() {
    const name = draft.name.trim()
    const rateMultiplier = Number(draft.rate_multiplier)
    if (!name) {
      toast.error("请输入分组名称")
      return
    }
    if (Number.isNaN(rateMultiplier) || rateMultiplier < 0) {
      toast.error("分组倍率必须大于等于 0")
      return
    }
    setSaving(true)
    try {
      const payload = {
        name,
        description: draft.description.trim(),
        platform: draft.platform,
        rate_multiplier: rateMultiplier,
        status: draft.status,
      }
      if (draft.id) {
        await apiFetch(`/ohlao/groups/${draft.id}`, { method: "PUT", body: JSON.stringify(payload) })
        toast.success(`本地分组「${name}」已更新`)
      } else {
        await apiFetch("/ohlao/groups", { method: "POST", body: JSON.stringify(payload) })
        toast.success(`本地分组「${name}」已创建`)
      }
      setDraft(EMPTY_DRAFT)
      await loadGroups()
      await onChanged?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存本地分组失败")
    } finally {
      setSaving(false)
    }
  }

  async function deleteGroup(group: LocalGroup) {
    if (!window.confirm(`确认删除本地分组「${group.name}」(#${group.id})？删除前请确认没有账号仍挂在该分组。`)) return
    setDeletingID(group.id)
    try {
      await apiFetch(`/ohlao/groups/${group.id}`, { method: "DELETE" })
      toast.success(`本地分组「${group.name}」已删除`)
      if (draft.id === group.id) setDraft(EMPTY_DRAFT)
      await loadGroups()
      await onChanged?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "删除本地分组失败")
    } finally {
      setDeletingID(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>本地 Sub2API 分组管理</DialogTitle>
          <DialogDescription>
            在 OPS 中直接查询、新建、修改名称/倍率/状态、删除本地分组，无需登录 Sub2API。“未分组”不是本地分组实体，只代表尚未加入任何启用分组的账号，请到分组运营的“未分组”卡片处理。
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 rounded-[var(--ui-radius)] border border-border bg-muted/20 p-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="lg-name">分组名称</Label>
            <Input id="lg-name" className="h-8 text-xs" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="新建或修改后的分组名" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lg-rate">分组倍率</Label>
            <Input id="lg-rate" className="h-8 text-xs" type="number" step="0.001" min={0} value={draft.rate_multiplier} onChange={(e) => setDraft({ ...draft, rate_multiplier: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lg-platform">平台</Label>
            <Select value={draft.platform} onValueChange={(platform) => setDraft({ ...draft, platform })}>
              <SelectTrigger id="lg-platform" className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="openai">openai</SelectItem>
                <SelectItem value="anthropic">anthropic</SelectItem>
                <SelectItem value="gemini">gemini</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="lg-status">状态</Label>
            <Select value={draft.status} onValueChange={(status) => setDraft({ ...draft, status })}>
              <SelectTrigger id="lg-status" className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">active（启用）</SelectItem>
                <SelectItem value="inactive">inactive（停用）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="lg-desc">描述（可选）</Label>
            <Input id="lg-desc" className="h-8 text-xs" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="分组用途说明" />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="button" size="sm" className="gap-1.5" disabled={saving} onClick={() => void saveGroup()}>
              {draft.id ? <Pencil className="size-3.5" /> : <Plus className="size-3.5" />}
              {draft.id ? `保存修改 #${draft.id}` : "新建本地分组"}
            </Button>
            {draft.id ? (
              <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setDraft(EMPTY_DRAFT)}>取消编辑</Button>
            ) : null}
            <Button type="button" size="sm" variant="outline" className="ml-auto gap-1.5" disabled={loading} onClick={() => void loadGroups()}>
              <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />刷新
            </Button>
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto rounded-[var(--ui-radius)] border border-border">
          <div className="border-b border-border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground tabular-nums">
            共 {groups.length} 个本地分组
          </div>
          {loading ? (
            <div className="p-4 text-center text-xs text-muted-foreground">加载本地分组…</div>
          ) : groups.length === 0 ? (
            <div className="p-4 text-center text-xs text-muted-foreground">暂无本地分组</div>
          ) : (
            <div className="divide-y divide-border">
              {groups.map((g) => (
                <div key={g.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{g.name} <span className="text-muted-foreground">#{g.id}</span></div>
                    <div className="truncate text-[11px] text-muted-foreground">{g.platform || "-"} · ×{g.rate_multiplier} · {g.status || "-"} {g.description ? `· ${g.description}` : ""}</div>
                  </div>
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => setDraft({ id: g.id, name: g.name, description: g.description || "", platform: g.platform || "openai", rate_multiplier: String(g.rate_multiplier), status: g.status || "active" })}>
                    <Pencil className="size-3" />编辑
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs text-destructive" disabled={deletingID === g.id} onClick={() => void deleteGroup(g)}>
                    <Trash2 className="size-3" />删除
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}