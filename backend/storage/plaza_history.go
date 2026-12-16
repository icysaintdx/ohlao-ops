package storage

import (
	"errors"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var ErrIncompletePlaza = errors.New("incomplete model plaza capture")

type PlazaSource struct {
	ChannelID     uint       `gorm:"primaryKey;autoIncrement:false" json:"channel_id"`
	ChannelName   string     `json:"channel_name"`
	Status        string     `json:"status"`
	CheckedAt     time.Time  `json:"checked_at"`
	LastSuccessAt *time.Time `json:"last_success_at"`
}

type PlazaSnapshot struct {
	ID          uint
	ChannelID   uint `gorm:"index"`
	ChannelName string
	CapturedAt  time.Time
	Rows        []UpstreamModel `gorm:"serializer:json" json:"-"`
}

type PlazaChange struct {
	ID          uint           `json:"id"`
	ChannelID   uint           `gorm:"index" json:"channel_id"`
	ChannelName string         `json:"channel_name"`
	GroupName   string         `json:"group_name"`
	ModelName   string         `json:"model_name"`
	Kind        string         `gorm:"size:32;index" json:"kind"`
	Before      map[string]any `gorm:"serializer:json;column:before_fields" json:"before"`
	After       map[string]any `gorm:"serializer:json;column:after_fields" json:"after"`
	ChangedAt   time.Time      `gorm:"index" json:"changed_at"`
	SnapshotID  uint           `gorm:"index" json:"snapshot_id"`
}

func migratePlazaHistory(db *gorm.DB) error {
	var ids []uint
	if err := db.Model(&UpstreamModel{}).Distinct("channel_id").Where("channel_id NOT IN (?)", db.Model(&PlazaSnapshot{}).Select("channel_id")).Pluck("channel_id", &ids).Error; err != nil {
		return err
	}
	for _, id := range ids {
		if err := db.Transaction(func(tx *gorm.DB) error {
			var rows []UpstreamModel
			if err := tx.Where("channel_id = ?", id).Order("fetched_at desc").Find(&rows).Error; err != nil {
				return err
			}
			if len(rows) == 0 {
				return nil
			}
			latest := rows[0]
			source := PlazaSource{ChannelID: id, ChannelName: latest.ChannelName, Status: "ok", CheckedAt: latest.FetchedAt, LastSuccessAt: &latest.FetchedAt}
			result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&source)
			if result.Error != nil || result.RowsAffected == 0 {
				return result.Error
			}
			return tx.Create(&PlazaSnapshot{ChannelID: id, ChannelName: latest.ChannelName, CapturedAt: latest.FetchedAt, Rows: rows}).Error
		}); err != nil {
			return err
		}
	}
	return nil
}

func (s *UpstreamModels) MarkPlazaFailure(id uint, name, status string, at time.Time) error {
	if id == 0 || (status != "failed" && status != "incomplete") {
		return ErrIncompletePlaza
	}
	source := PlazaSource{ChannelID: id, ChannelName: name, Status: status, CheckedAt: at}
	return s.db.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "channel_id"}}, DoUpdates: clause.AssignmentColumns([]string{"channel_name", "status", "checked_at"})}).Create(&source).Error
}

func (s *UpstreamModels) ReplaceChannel(channelID uint, rows []UpstreamModel, complete bool) error {
	if !complete || channelID == 0 || len(rows) == 0 {
		return ErrIncompletePlaza
	}
	seen := make(map[plazaKey]bool, len(rows))
	for _, row := range rows {
		key := plazaKey{row.GroupName, row.ModelName}
		if row.ChannelID != channelID || strings.TrimSpace(row.ModelName) == "" || seen[key] {
			return ErrIncompletePlaza
		}
		seen[key] = true
	}
	facts, err := plazaFacts(rows)
	if err != nil {
		return err
	}
	return s.db.Transaction(func(tx *gorm.DB) error {
		now := time.Now().UTC()
		source := PlazaSource{ChannelID: channelID, ChannelName: rows[0].ChannelName, Status: "ok", CheckedAt: now, LastSuccessAt: &now}
		if err := tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&source).Error; err != nil {
			return err
		}
		var previous PlazaSnapshot
		if err := tx.Where("channel_id = ?", channelID).Order("id desc").Limit(1).Find(&previous).Error; err != nil {
			return err
		}
		next := PlazaSnapshot{ChannelID: channelID, ChannelName: source.ChannelName, CapturedAt: now, Rows: rows}
		if err := tx.Create(&next).Error; err != nil {
			return err
		}
		if previous.ID != 0 {
			oldFacts, err := plazaFacts(previous.Rows)
			if err != nil {
				return err
			}
			changes := diffPlaza(oldFacts, facts, next, now)
			if len(changes) > 0 {
				if err := tx.CreateInBatches(changes, 80).Error; err != nil {
					return err
				}
			}
		}
		if err := tx.Where("channel_id = ?", channelID).Delete(&UpstreamModel{}).Error; err != nil {
			return err
		}
		return tx.CreateInBatches(rows, 200).Error
	})
}

type PlazaPage struct {
	Items   []PlazaChange `json:"items"`
	Total   int64         `json:"total"`
	Page    int           `json:"page"`
	Limit   int           `json:"limit"`
	Sources []PlazaSource `json:"sources"`
}

func (s *UpstreamModels) PlazaChanges(id uint, kind string, page, limit int) (PlazaPage, error) {
	result := PlazaPage{Page: page, Limit: limit, Items: []PlazaChange{}, Sources: []PlazaSource{}}
	err := s.db.Transaction(func(tx *gorm.DB) error {
		query := tx.Model(&PlazaChange{})
		if id != 0 {
			query = query.Where("channel_id = ?", id)
		}
		if kind != "" {
			query = query.Where("kind = ?", kind)
		}
		if err := query.Count(&result.Total).Error; err != nil {
			return err
		}
		if err := query.Order("changed_at desc, id desc").Limit(limit).Offset((page - 1) * limit).Find(&result.Items).Error; err != nil {
			return err
		}
		return tx.Order("channel_id").Find(&result.Sources).Error
	})
	return result, err
}
