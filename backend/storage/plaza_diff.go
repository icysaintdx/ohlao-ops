package storage

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"
)

type plazaFact struct {
	Group  string         `json:"group_name"`
	Model  string         `json:"model_name"`
	Price  map[string]any `json:"price"`
	Params map[string]any `json:"params"`
}

func fingerprintPlaza(value any) string {
	encoded, _ := json.Marshal(value)
	return fmt.Sprintf("%x", sha256.Sum256(encoded))
}

var plazaSpec = regexp.MustCompile(`(?i)^(?:[0-9]{1,5}(?:\.[0-9]{1,3})?(?:p|k|s|秒|:[0-9]{1,5}|x[0-9]{1,5})?|sd|hd|fhd|uhd|auto|default)$`)
var plazaUnit = regexp.MustCompile(`(?i)^(?:per_)?(?:second|millisecond|request|call|token|image|video|minute|次|秒|张|百万token|1m_tokens|1k_tokens)s?$`)

func readablePlazaField(key string, value any) bool {
	switch key {
	case "unit", "request_price_display_unit":
		text, ok := value.(string)
		return ok && plazaUnit.MatchString(text)
	case "resolution_prices", "input_resolution_prices", "resolution_unit_price_fen":
		table, ok := value.(map[string]any)
		if !ok || len(table) > 128 {
			return false
		}
		for spec, price := range table {
			if _, ok := price.(float64); !ok || !plazaSpec.MatchString(spec) {
				return false
			}
		}
		return true
	case "resolution", "resolutions", "ratios", "duration_seconds", "supported_sizes", "supported_durations":
		if text, ok := value.(string); ok {
			return plazaSpec.MatchString(text)
		}
		list, ok := value.([]any)
		if !ok || len(list) > 128 {
			return false
		}
		for _, entry := range list {
			if _, ok := entry.(float64); ok {
				continue
			}
			if text, ok := entry.(string); !ok || !plazaSpec.MatchString(text) {
				return false
			}
		}
		sort.Slice(list, func(left, right int) bool { return fmt.Sprint(list[left]) < fmt.Sprint(list[right]) })
		return true
	}
	return false
}

func plazaFields(dest, source map[string]any, keys string) {
	for _, key := range strings.Fields(keys) {
		if readablePlazaField(key, source[key]) {
			dest[key] = source[key]
			continue
		}
		switch value := source[key].(type) {
		case float64, bool:
			dest[key] = value
		case string:
			if value != "" {
				dest[key+"_sha256"] = fingerprintPlaza(value)
			}
		case []any, map[string]any:
			dest[key+"_sha256"] = fingerprintPlaza(value)
		}
	}
}

func plazaFacts(rows []UpstreamModel) ([]plazaFact, error) {
	facts := make([]plazaFact, 0, len(rows))
	for _, row := range rows {
		var raw, pricing map[string]any
		if row.RawJSON != "" && json.Unmarshal([]byte(row.RawJSON), &raw) != nil ||
			row.PricingJSON != "" && json.Unmarshal([]byte(row.PricingJSON), &pricing) != nil {
			return nil, ErrIncompletePlaza
		}
		price := map[string]any{
			"billing_mode": row.BillingMode, "billing_kind": row.BillingKind, "quota_type": row.QuotaType,
			"input_price": row.InputPrice, "output_price": row.OutputPrice, "cache_read_price": row.CacheReadPrice,
			"cache_write_price": row.CacheWritePrice, "per_request_price": row.PerRequestPrice,
			"model_ratio": row.ModelRatio, "completion_ratio": row.CompletionRatio, "model_price": row.ModelPrice,
		}
		if row.BillingExpr != "" {
			price["billing_expr_sha256"] = fingerprintPlaza(row.BillingExpr)
		}
		group, _ := raw["group"].(map[string]any)
		plazaFields(price, group, "rate_multiplier peak_rate_enabled peak_start peak_end peak_rate_multiplier image_rate_independent image_rate_multiplier video_rate_independent video_rate_multiplier long_context_pricing_enabled")
		plazaFields(price, pricing, "unit unit_price group_ratio resolution_prices input_resolution_prices reference_unit_price billing_expr tiers intervals long_context_input_price long_context_output_price long_context_threshold")
		plazaFields(price, raw, "billing_usage_schema doubao_video_output_pricing request_price_units request_price_display_unit unit unit_price_fen resolution_unit_price_fen reference_unit_price_fen retail_schedule")
		endpoints := strings.Split(row.Endpoints, ",")
		sort.Strings(endpoints)
		params := map[string]any{"category": row.Category, "group_id": row.GroupID, "platform": row.Platform, "vendor": row.Vendor, "endpoints_sha256": fingerprintPlaza(endpoints)}
		if row.Description != "" {
			params["description_sha256"] = fingerprintPlaza(row.Description)
		}
		for _, fields := range []map[string]any{pricing, raw} {
			plazaFields(params, fields, "resolution resolutions ratios duration_seconds min_duration max_duration prompt_max_length reference_supported reference_limits max_tokens context_length supported_sizes supported_durations parameters")
		}
		facts = append(facts, plazaFact{row.GroupName, row.ModelName, price, params})
	}
	return facts, nil
}

type plazaKey struct{ group, model string }

func plazaIndex(facts []plazaFact) (map[plazaKey]plazaFact, map[string]bool) {
	models := make(map[plazaKey]plazaFact, len(facts))
	groups := map[string]bool{}
	for _, fact := range facts {
		models[plazaKey{fact.Group, fact.Model}] = fact
		if fact.Group != "" {
			groups[fact.Group] = true
		}
	}
	return models, groups
}

func diffPlaza(previous, current []plazaFact, next PlazaSnapshot, at time.Time) []PlazaChange {
	oldModels, oldGroups := plazaIndex(previous)
	newModels, newGroups := plazaIndex(current)
	var changes []PlazaChange
	add := func(kind, group, model string, before, after map[string]any) {
		changes = append(changes, PlazaChange{ChannelID: next.ChannelID, ChannelName: next.ChannelName, GroupName: group, ModelName: model, SnapshotID: next.ID, Kind: kind, Before: before, After: after, ChangedAt: at})
	}
	for group := range oldGroups {
		if !newGroups[group] {
			add("group_removed", group, "", map[string]any{"group_name": group}, nil)
		}
	}
	for group := range newGroups {
		if !oldGroups[group] {
			add("group_added", group, "", nil, map[string]any{"group_name": group})
		}
	}
	for key, old := range oldModels {
		if _, ok := newModels[key]; !ok {
			add("model_removed", key.group, key.model, map[string]any{"price": old.Price, "params": old.Params}, nil)
		}
	}
	for key, fact := range newModels {
		old, ok := oldModels[key]
		if !ok {
			add("model_added", key.group, key.model, nil, map[string]any{"price": fact.Price, "params": fact.Params})
			continue
		}
		if fingerprintPlaza(old.Price) != fingerprintPlaza(fact.Price) {
			add("price_changed", key.group, key.model, old.Price, fact.Price)
		}
		if fingerprintPlaza(old.Params) != fingerprintPlaza(fact.Params) {
			add("params_changed", key.group, key.model, old.Params, fact.Params)
		}
	}
	return changes
}
