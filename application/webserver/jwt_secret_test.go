package gatesentryWebserver

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/golang-jwt/jwt/v5"
)

func TestConfigureJWTSecretFromEnv(t *testing.T) {
	secret := strings.Repeat("k", minJWTSecretLen)
	t.Setenv("GS_JWT_SECRET", secret)
	if err := ConfigureJWTSecret(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	token, err := CreateToken("admin")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := jwt.Parse(token, func(token *jwt.Token) (interface{}, error) {
		return []byte(secret), nil
	})
	if err != nil || !parsed.Valid {
		t.Fatalf("token not valid under the env key: %v", err)
	}
}

func TestConfigureJWTSecretRejectsShortKey(t *testing.T) {
	t.Setenv("GS_JWT_SECRET", "too-short")
	if err := ConfigureJWTSecret(t.TempDir()); err == nil {
		t.Fatal("expected a short key to be rejected")
	}
}

func TestConfigureJWTSecretPersistsWhenEnvUnset(t *testing.T) {
	t.Setenv("GS_JWT_SECRET", "")
	dir := t.TempDir()
	if err := ConfigureJWTSecret(dir); err != nil {
		t.Fatal(err)
	}
	first, err := os.ReadFile(filepath.Join(dir, "jwt.secret"))
	if err != nil {
		t.Fatal(err)
	}
	if len(strings.TrimSpace(string(first))) < minJWTSecretLen {
		t.Fatalf("stored key too short: %d", len(first))
	}
	token, err := CreateToken("admin")
	if err != nil {
		t.Fatal(err)
	}
	if err := ConfigureJWTSecret(dir); err != nil {
		t.Fatal(err)
	}
	parsed, err := jwt.Parse(token, func(token *jwt.Token) (interface{}, error) {
		return hmacSampleSecret, nil
	})
	if err != nil || !parsed.Valid {
		t.Fatalf("restart did not keep the same key: %v", err)
	}
}
