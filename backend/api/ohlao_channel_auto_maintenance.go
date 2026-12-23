package api

import (
	"context"
	"fmt"
	"strings"

	"github.com/bejix/upstream-ops/backend/connector"
	"github.com/bejix/upstream-ops/backend/storage"
	"github.com/bejix/upstream-ops/backend/sub2api"
)

// runChannelAutoMaintenance executes the optional unattended maintenance steps
// configured on a channel group-sync policy: synchronize upstream key names to
// their current group names (plus linked local account display names), and
// remove local Sub2API accounts whose upstream API key no longer exists.
func runChannelAutoMaintenance(
	ctx context.Context,
	d *Deps,
	ch storage.Channel,
	policy storage.OHLaoChannelGroupSyncPolicy,
	res *channelGroupSyncResult,
) {
	if res == nil || d == nil || d.ChannelSvc == nil {
		return
	}
	if !policy.AutoRenameKeys && !policy.AutoCleanupStaleAccounts {
		return
	}
	groupsRaw, err := d.ChannelSvc.ListAPIKeyGroups(ctx, ch.ID)
	if err != nil {
		res.Warnings = append(res.Warnings, "自动维护读取上游分组失败: "+err.Error())
		return
	}
	upstreamKeys, err := listAllChannelAPIKeys(ctx, d, ch.ID)
	if err != nil {
		res.Warnings = append(res.Warnings, "自动维护读取上游密钥失败: "+err.Error())
		return
	}
	adminClient, _, err := resolveChannelKeysAdminClient(ctx, d)
	if err != nil {
		res.Warnings = append(res.Warnings, "自动维护无法连接 Sub2API: "+err.Error())
		return
	}

	accountRows := []channelKeyAccountRow{}
	if openChannelKeysSubDB != nil {
		if subDB, dbErr := openChannelKeysSubDB(ctx); dbErr == nil {
			if rows, aErr := loadChannelKeyAccountRows(ctx, subDB); aErr == nil {
				accountRows = rows
			} else {
				res.Warnings = append(res.Warnings, "自动维护读取本地账号失败: "+aErr.Error())
			}
		}
	}
	keyBySecret := make(map[string]connector.APIKey, len(upstreamKeys)*2)
	for _, k := range upstreamKeys {
		indexAPIKeySecret(keyBySecret, k)
	}
	linkedByKeyID := map[int64][]channelKeyAccountRow{}
	matchedAccountIDs := map[int64]bool{}
	for _, row := range accountRows {
		key, ok, _ := matchUpstreamAPIKey(row.Baseline, upstreamKeys, keyBySecret)
		if !ok || key.ID <= 0 {
			continue
		}
		matchedAccountIDs[row.Baseline.ID] = true
		linkedByKeyID[key.ID] = append(linkedByKeyID[key.ID], row)
	}

	if policy.AutoRenameKeys {
		type renamer interface {
			RenameAccount(context.Context, int64, string) (*sub2api.AdminAccount, error)
		}
		accountRenamer, canRename := adminClient.(renamer)
		groupByID := map[int64]connector.APIKeyGroup{}
		for _, g := range groupsRaw {
			if g.ID != nil && *g.ID > 0 {
				groupByID[*g.ID] = g
			}
		}
		for _, k := range upstreamKeys {
			if k.GroupID == nil || *k.GroupID <= 0 {
				continue
			}
			g, ok := groupByID[*k.GroupID]
			if !ok {
				continue
			}
			target := strings.TrimSpace(g.Name)
			if target == "" {
				continue
			}
			if strings.TrimSpace(k.Name) != target {
				newName := target
				if _, uErr := d.ChannelSvc.UpdateAPIKey(ctx, ch.ID, k.ID, connector.APIKeyUpdateRequest{Name: &newName}); uErr != nil {
					res.Warnings = append(res.Warnings, fmt.Sprintf("Key #%d 自动改名失败: %v", k.ID, uErr))
					continue
				}
				res.KeysRenamed++
			}
			if !canRename {
				continue
			}
			localName := channelGroupSyncAccountName(ch, target)
			for _, row := range linkedByKeyID[k.ID] {
				if strings.TrimSpace(row.Baseline.Name) == localName {
					continue
				}
				if _, rErr := accountRenamer.RenameAccount(ctx, row.Baseline.ID, localName); rErr != nil {
					if rErr == sub2api.ErrNotFound {
						continue
					}
					res.Warnings = append(res.Warnings, fmt.Sprintf("账号 #%d 自动改名失败: %v", row.Baseline.ID, rErr))
					continue
				}
				res.AccountsRenamed++
			}
		}
	}

	if policy.AutoCleanupStaleAccounts {
		for _, row := range accountRows {
			if matchedAccountIDs[row.Baseline.ID] {
				continue
			}
			if !accountKeyMatchesChannel(ch, row.Baseline) {
				continue
			}
			if err := adminClient.DeleteAccount(ctx, row.Baseline.ID); err != nil && err != sub2api.ErrNotFound {
				res.Warnings = append(res.Warnings, fmt.Sprintf("失效账号 #%d 自动清理失败: %v", row.Baseline.ID, err))
				continue
			}
			res.StaleDeleted++
		}
	}

	if res.KeysRenamed > 0 || res.AccountsRenamed > 0 || res.StaleDeleted > 0 {
		invalidateChannelAPIKeysCache(ch.ID)
		invalidateChannelRelatedCaches(ctx, d, ch.ID)
	}
}
