//go:build integration

package migrations_test

import (
	"context"
	"database/sql"
	"errors"
	"reflect"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/pressly/goose/v3"
)

// Migration 00070 expands the industries catalog (frontend-approved list,
// 2026-11-28): 47 active industries in alphabetical order by label_es, «Otro»
// last, the 9 original ids kept (four relabeled), additive and reversible.

type industryRow struct {
	ID, LabelES, LabelEN string
	Sort                 int
}

var catalog70 = []industryRow{
	{"public_administration", "Administración pública", "Public administration", 10},
	{"aerospace", "Aeroespacial", "Aerospace", 20},
	{"agriculture", "Agricultura, ganadería y pesca", "Agriculture, livestock and fishing", 30},
	{"food_beverage", "Alimentos y bebidas", "Food and beverage", 40},
	{"architecture_design", "Arquitectura y diseño", "Architecture and design", 50},
	{"arts_entertainment", "Artes y entretenimiento", "Arts and entertainment", 60},
	{"automotive", "Automotriz", "Automotive", 70},
	{"banking", "Banca", "Banking", 80},
	{"real_estate", "Bienes raíces", "Real estate", 90},
	{"bpo_call_center", "Call center y BPO", "Call center and BPO", 100},
	{"wholesale", "Comercio al por mayor", "Wholesale", 110},
	{"retail", "Comercio al por menor", "Retail", 120},
	{"ecommerce", "Comercio electrónico", "E-commerce", 130},
	{"construction", "Construcción", "Construction", 140},
	{"consulting", "Consultoría", "Consulting", 150},
	{"consumer_goods", "Consumo masivo", "Consumer goods", 160},
	{"accounting", "Contabilidad y auditoría", "Accounting and auditing", 170},
	{"sports_wellness", "Deportes y bienestar", "Sports and wellness", 180},
	{"medical_devices", "Dispositivos médicos", "Medical devices", 190},
	{"education", "Educación", "Education", 200},
	{"electronics", "Electrónica y semiconductores", "Electronics and semiconductors", 210},
	{"energy_utilities", "Energía y servicios públicos", "Energy and utilities", 220},
	{"pharmaceutical", "Farmacéutica", "Pharmaceutical", 230},
	{"hospitality", "Hotelería y turismo", "Hospitality and tourism", 240},
	{"research", "Investigación y desarrollo", "Research and development", 250},
	{"facilities_services", "Limpieza y mantenimiento", "Facilities services", 260},
	{"logistics_transportation", "Logística y transporte", "Logistics and transportation", 270},
	{"manufacturing", "Manufactura", "Manufacturing", 280},
	{"industrial_machinery", "Maquinaria y equipo industrial", "Industrial machinery", 290},
	{"marketing_advertising", "Marketing y publicidad", "Marketing and advertising", 300},
	{"environmental_services", "Medio ambiente y reciclaje", "Environmental services", 310},
	{"media_communications", "Medios y comunicación", "Media and communications", 320},
	{"mining", "Minería", "Mining", 330},
	{"fashion_textile", "Moda y textil", "Fashion and textiles", 340},
	{"nonprofit", "Organizaciones sin fines de lucro", "Nonprofit", 350},
	{"oil_gas", "Petróleo y gas", "Oil and gas", 360},
	{"chemicals", "Química", "Chemicals", 370},
	{"staffing_recruiting", "Reclutamiento y recursos humanos", "Staffing and recruiting", 380},
	{"restaurants_food_service", "Restaurantes y servicios de alimentos", "Restaurants and food service", 390},
	{"healthcare", "Salud", "Healthcare", 400},
	{"private_security", "Seguridad privada", "Private security", 410},
	{"insurance", "Seguros", "Insurance", 420},
	{"finance", "Servicios financieros", "Financial services", 430},
	{"legal", "Servicios legales", "Legal services", 440},
	{"technology", "Tecnologías de la información", "Information technology", 450},
	{"telecommunications", "Telecomunicaciones", "Telecommunications", 460},
	{"other", "Otro", "Other", 999},
}

// The 00001 seed, restored exactly by the down migration.
var catalog1 = []industryRow{
	{"technology", "Tecnología", "Technology", 10},
	{"retail", "Comercio", "Retail", 20},
	{"manufacturing", "Manufactura", "Manufacturing", 30},
	{"finance", "Finanzas", "Finance", 40},
	{"healthcare", "Salud", "Healthcare", 50},
	{"education", "Educación", "Education", 60},
	{"construction", "Construcción", "Construction", 70},
	{"hospitality", "Hostelería", "Hospitality", 80},
	{"other", "Otro", "Other", 999},
}

// activeIndustries reads the catalog exactly as GET /industries does
// (db/queries/industries.sql: active, ORDER BY sort_order, id).
func activeIndustries(t *testing.T, db *sql.DB) []industryRow {
	t.Helper()
	rows, err := db.QueryContext(context.Background(),
		`SELECT id, label_es, label_en, sort_order FROM industries WHERE active = true ORDER BY sort_order, id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []industryRow
	for rows.Next() {
		var r industryRow
		if err := rows.Scan(&r.ID, &r.LabelES, &r.LabelEN, &r.Sort); err != nil {
			t.Fatal(err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestMigration00070IndustriesCatalog(t *testing.T) {
	db, _, _ := isolatedMigrationDB(t)

	gooseDownTo(t, db, 69)
	if got := activeIndustries(t, db); !reflect.DeepEqual(got, catalog1) {
		t.Fatalf("before 00070:\n got %+v\nwant %+v", got, catalog1)
	}

	if len(catalog70) != 47 {
		t.Fatalf("fixture size %d, want the approved 47", len(catalog70))
	}
	gooseUpTo(t, db, 70)
	if got := activeIndustries(t, db); !reflect.DeepEqual(got, catalog70) {
		t.Fatalf("after 00070 (%d rows):\n got %+v\nwant %+v", len(got), got, catalog70)
	}

	// Down restores the original 9 exactly and removes every new id.
	gooseDownTo(t, db, 69)
	if got := activeIndustries(t, db); !reflect.DeepEqual(got, catalog1) {
		t.Fatalf("after down:\n got %+v\nwant %+v", got, catalog1)
	}
	var total int
	if err := db.QueryRow(`SELECT count(*) FROM industries`).Scan(&total); err != nil || total != len(catalog1) {
		t.Fatalf("rows after down: %d (%v)", total, err)
	}

	// Up again is clean (no leftovers from the first run).
	gooseUpTo(t, db, 70)
	if got := activeIndustries(t, db); !reflect.DeepEqual(got, catalog70) {
		t.Fatalf("after re-up (%d rows):\n got %+v\nwant %+v", len(got), got, catalog70)
	}
}

// A company that already uses a new industry blocks the down migration (FK),
// so a rollback never leaves a company without its industry; the refused down
// is atomic: version, labels and rows stay exactly as 00070 left them.
func TestMigration00070DownRefusesReferencedIndustry(t *testing.T) {
	db, _, _ := isolatedMigrationDB(t)
	gooseDownTo(t, db, 69)
	gooseUpTo(t, db, 70)

	if _, err := db.Exec(`INSERT INTO companies (id, name, rfc, industry_id, status) VALUES ($1, 'Minera Prueba', 'MIN261128AB1', 'mining', 'active')`, uuid.New()); err != nil {
		t.Fatalf("company with a new industry: %v", err)
	}
	err := downTo(db, 69)
	var pgErr *pgconn.PgError
	if err == nil || !errors.As(err, &pgErr) || pgErr.Code != "23503" {
		t.Fatalf("down with a referenced new industry: %v", err)
	}
	if v, verr := goose.GetDBVersion(db); verr != nil || v != 70 {
		t.Fatalf("version after refused down: %d (%v)", v, verr)
	}
	if got := activeIndustries(t, db); !reflect.DeepEqual(got, catalog70) {
		t.Fatalf("catalog after refused down (%d rows):\n got %+v\nwant %+v", len(got), got, catalog70)
	}
}

// downTo rolls back to version (exclusive of later ones) and returns goose's error.
func downTo(db *sql.DB, version int64) error {
	if err := goose.SetDialect("postgres"); err != nil {
		return err
	}
	return goose.DownTo(db, ".", version)
}
