package storage

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/glebarez/sqlite"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

func plazaTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: newGormLogger()})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { sqlDB.Close() })
	return db
}

func TestPlazaColumnTypes(t *testing.T) {
	for _, model := range []any{&PlazaSnapshot{}, &PlazaChange{}} {
		parsed, err := schema.Parse(model, &sync.Map{}, schema.NamingStrategy{})
		if err != nil {
			t.Fatal(err)
		}
		for _, name := range []string{"Rows", "Before", "After"} {
			field := parsed.LookUpField(name)
			if field == nil {
				continue
			}
			if field.Serializer == nil || postgres.New(postgres.Config{}).DataTypeOf(field) != "text" || mysql.New(mysql.Config{}).DataTypeOf(field) != "longtext" {
				t.Fatalf("unexpected serializer type: %s", name)
			}
		}
	}
}

func TestPlazaLegacyBaselineAndRollback(t *testing.T) {
	db := plazaTestDB(t)
	if err := db.AutoMigrate(&UpstreamModel{}); err != nil {
		t.Fatal(err)
	}
	at := time.Now().UTC().Add(-time.Hour)
	seed := UpstreamModel{ChannelID: 1, ChannelName: "site", GroupName: "group", ModelName: "m", FetchedAt: at, BillingExpr: "formula_a", RawJSON: `{"group":{"rate_multiplier":1.25},"extra":"private-marker"}`}
	if err := db.Create(&seed).Error; err != nil {
		t.Fatal(err)
	}
	for round := 0; round < 2; round++ {
		if err := AutoMigrate(db); err != nil {
			t.Fatal(err)
		}
	}
	repo := NewUpstreamModels(db)
	var history []PlazaSnapshot
	if err := db.Find(&history).Error; err != nil || len(history) != 1 || len(history[0].Rows) != 1 || history[0].Rows[0].RawJSON != seed.RawJSON || !history[0].CapturedAt.Equal(at) {
		t.Fatalf("baseline not preserved: %v", err)
	}
	encoded, err := json.Marshal(history)
	if err != nil || strings.Contains(string(encoded), "private-marker") {
		t.Fatal("snapshot exposed")
	}
	next := seed
	next.ID = 0
	next.BillingExpr = "formula_b"
	if err := repo.ReplaceChannel(1, []UpstreamModel{next}, true); err != nil {
		t.Fatal(err)
	}
	page, err := repo.PlazaChanges(1, "", 1, 10)
	if err != nil || page.Total != 1 || page.Items[0].Kind != "price_changed" || page.Items[0].Before["billing_expr_sha256"] == page.Items[0].After["billing_expr_sha256"] {
		t.Fatalf("expression diff: %+v %v", page, err)
	}
	if err := db.Exec(`CREATE TRIGGER fail_write BEFORE INSERT ON upstream_models BEGIN SELECT RAISE(ABORT,'test'); END`).Error; err != nil {
		t.Fatal(err)
	}
	if err := repo.ReplaceChannel(1, []UpstreamModel{seed}, true); err == nil {
		t.Fatal("expected failure")
	}
	var count int64
	if err := db.Model(&PlazaSnapshot{}).Count(&count).Error; err != nil || count != 2 {
		t.Fatalf("incorrect snapshots: %d %v", count, err)
	}
	rows, total, err := repo.List(UpstreamModelFilter{})
	if err != nil || total != 1 || rows[0].BillingExpr != "formula_b" {
		t.Fatal("current rows lost")
	}
	after, err := repo.PlazaChanges(1, "", 1, 10)
	if err != nil || after.Total != 1 || !after.Sources[0].CheckedAt.Equal(page.Sources[0].CheckedAt) {
		t.Fatal("transaction did not roll back")
	}
}

func TestPlazaMembershipAndIsolation(t *testing.T) {
	db := plazaTestDB(t)
	if err := db.AutoMigrate(&UpstreamModel{}, &PlazaSnapshot{}, &PlazaChange{}, &PlazaSource{}); err != nil {
		t.Fatal(err)
	}
	repo := NewUpstreamModels(db)
	for _, id := range []uint{1, 2} {
		for _, group := range []string{"a", "b", "b"} {
			row := UpstreamModel{ChannelID: id, GroupName: group, ModelName: "m"}
			if err := repo.ReplaceChannel(id, []UpstreamModel{row}, true); err != nil {
				t.Fatal(err)
			}
		}
	}
	page, err := repo.PlazaChanges(1, "", 1, 10)
	if err != nil || page.Total != 4 || len(page.Sources) != 2 {
		t.Fatalf("unexpected results %+v %v", page, err)
	}
	kinds := map[string]bool{}
	for _, item := range page.Items {
		kinds[item.Kind] = true
	}
	for _, kind := range []string{"group_added", "group_removed", "model_added", "model_removed"} {
		if !kinds[kind] {
			t.Fatal(kind)
		}
	}
	next, err := repo.PlazaChanges(0, "model_added", 2, 1)
	if err != nil || next.Total != 2 || len(next.Items) != 1 || next.Items[0].ChannelID != 1 || next.Items[0].Before != nil {
		t.Fatalf("pagination %+v %v", next, err)
	}
}
