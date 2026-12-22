package gatesentry2logger

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRotateOversizedLog(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "log.db")
	if err := os.WriteFile(path, []byte(strings.Repeat("x", 80)), 0644); err != nil {
		t.Fatal(err)
	}
	rotateOversizedLog(path, 40)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("oversized log.db should have been renamed")
	}
	matches, err := filepath.Glob(filepath.Join(dir, "log.db.bak-*"))
	if err != nil {
		t.Fatal(err)
	}
	if len(matches) != 1 {
		t.Fatalf("backups = %v", matches)
	}
	rotateOversizedLog(path, 40)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("missing log should stay missing")
	}
}
