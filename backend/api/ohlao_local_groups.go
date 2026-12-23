package api

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/bejix/upstream-ops/backend/sub2api"
	"github.com/gin-gonic/gin"
)

type localGroupPayload struct {
	Name                     *string  `json:"name"`
	Description              *string  `json:"description"`
	Platform                 *string  `json:"platform"`
	RateMultiplier           *float64 `json:"rate_multiplier"`
	IsExclusive              *bool    `json:"is_exclusive"`
	Status                   *string  `json:"status"`
	CopyAccountsFromGroupIDs []int64  `json:"copy_accounts_from_group_ids"`
}

func localGroupRateValid(v float64) bool {
	return v >= 0 && !math.IsNaN(v) && !math.IsInf(v, 0)
}

func localGroupStatusValid(status string) bool {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "", "active", "inactive", "disabled":
		return true
	default:
		return false
	}
}

func ohlaoListLocalGroups(c *gin.Context) {
	groups, err := sub2api.NewLocalGroupAdminClient().ListLocalGroups(c.Request.Context())
	if err != nil {
		fail(c, http.StatusBadGateway, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": groups})
}

func ohlaoCreateLocalGroup(c *gin.Context, d *Deps) {
	if rejectIfSub2WriteDisabled(c) {
		return
	}
	var in localGroupPayload
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, err)
		return
	}
	name := ""
	if in.Name != nil {
		name = strings.TrimSpace(*in.Name)
	}
	if name == "" {
		fail(c, http.StatusBadRequest, errors.New("分组名称不能为空"))
		return
	}
	payload := map[string]any{"name": name}
	if in.Description != nil {
		payload["description"] = strings.TrimSpace(*in.Description)
	}
	if in.Platform != nil && strings.TrimSpace(*in.Platform) != "" {
		payload["platform"] = strings.ToLower(strings.TrimSpace(*in.Platform))
	}
	if in.RateMultiplier != nil {
		if !localGroupRateValid(*in.RateMultiplier) {
			fail(c, http.StatusBadRequest, errors.New("分组倍率必须大于等于 0"))
			return
		}
		payload["rate_multiplier"] = *in.RateMultiplier
	}
	if in.IsExclusive != nil {
		payload["is_exclusive"] = *in.IsExclusive
	}
	if in.Status != nil && strings.TrimSpace(*in.Status) != "" {
		if !localGroupStatusValid(*in.Status) {
			fail(c, http.StatusBadRequest, errors.New("分组状态无效"))
			return
		}
		payload["status"] = strings.ToLower(strings.TrimSpace(*in.Status))
	}
	if len(in.CopyAccountsFromGroupIDs) > 0 {
		payload["copy_accounts_from_group_ids"] = in.CopyAccountsFromGroupIDs
	}
	group, err := sub2api.NewLocalGroupAdminClient().CreateLocalGroup(c.Request.Context(), payload)
	if err != nil {
		fail(c, http.StatusBadGateway, err)
		return
	}
	invalidateChannelRelatedCaches(c.Request.Context(), d, 0)
	c.JSON(http.StatusCreated, gin.H{"data": group})
}

func ohlaoUpdateLocalGroup(c *gin.Context, d *Deps) {
	if rejectIfSub2WriteDisabled(c) {
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		fail(c, http.StatusBadRequest, errors.New("分组 ID 无效"))
		return
	}
	var in localGroupPayload
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, err)
		return
	}
	payload := map[string]any{}
	if in.Name != nil {
		name := strings.TrimSpace(*in.Name)
		if name == "" {
			fail(c, http.StatusBadRequest, errors.New("分组名称不能为空"))
			return
		}
		payload["name"] = name
	}
	if in.Description != nil {
		payload["description"] = strings.TrimSpace(*in.Description)
	}
	if in.Platform != nil && strings.TrimSpace(*in.Platform) != "" {
		payload["platform"] = strings.ToLower(strings.TrimSpace(*in.Platform))
	}
	if in.RateMultiplier != nil {
		if !localGroupRateValid(*in.RateMultiplier) {
			fail(c, http.StatusBadRequest, errors.New("分组倍率必须大于等于 0"))
			return
		}
		payload["rate_multiplier"] = *in.RateMultiplier
	}
	if in.IsExclusive != nil {
		payload["is_exclusive"] = *in.IsExclusive
	}
	if in.Status != nil {
		if !localGroupStatusValid(*in.Status) {
			fail(c, http.StatusBadRequest, errors.New("分组状态无效"))
			return
		}
		payload["status"] = strings.ToLower(strings.TrimSpace(*in.Status))
	}
	if len(payload) == 0 {
		fail(c, http.StatusBadRequest, errors.New("没有需要更新的分组字段"))
		return
	}
	group, err := sub2api.NewLocalGroupAdminClient().UpdateLocalGroup(c.Request.Context(), id, payload)
	if err != nil {
		fail(c, http.StatusBadGateway, err)
		return
	}
	invalidateChannelRelatedCaches(c.Request.Context(), d, 0)
	c.JSON(http.StatusOK, gin.H{"data": group})
}

func ohlaoDeleteLocalGroup(c *gin.Context, d *Deps) {
	if rejectIfSub2WriteDisabled(c) {
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		fail(c, http.StatusBadRequest, errors.New("分组 ID 无效"))
		return
	}
	if err := sub2api.NewLocalGroupAdminClient().DeleteLocalGroup(c.Request.Context(), id); err != nil {
		fail(c, http.StatusBadGateway, err)
		return
	}
	invalidateChannelRelatedCaches(c.Request.Context(), d, 0)
	c.JSON(http.StatusOK, gin.H{"ok": true, "id": id})
}
