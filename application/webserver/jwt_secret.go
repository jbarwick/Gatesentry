package gatesentryWebserver

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
)

// minJWTSecretLen is longer than the old in-source sample key, so that
// value is rejected by length without being stored in the source.
const minJWTSecretLen = 32

// ConfigureJWTSecret loads the admin JWT HMAC key.
// GS_JWT_SECRET wins. Otherwise a key is read or created at jwt.secret
// in the data directory so a restart keeps the same key.
func ConfigureJWTSecret(dataDir string) error {
	secret := strings.TrimSpace(os.Getenv("GS_JWT_SECRET"))
	if strings.EqualFold(secret, "CHANGE_ME") {
		return fmt.Errorf("GS_JWT_SECRET is a public placeholder; set a private value of at least %d characters", minJWTSecretLen)
	}
	if secret == "" {
		path := filepath.Join(dataDir, "jwt.secret")
		b, err := os.ReadFile(path)
		if err == nil {
			secret = strings.TrimSpace(string(b))
		}
		if secret == "" || strings.EqualFold(secret, "CHANGE_ME") {
			raw := make([]byte, 32)
			if _, err := rand.Read(raw); err != nil {
				return fmt.Errorf("generate JWT secret: %w", err)
			}
			secret = hex.EncodeToString(raw)
			if err := os.MkdirAll(dataDir, 0755); err != nil {
				return fmt.Errorf("create data dir for JWT secret: %w", err)
			}
			if err := os.WriteFile(path, []byte(secret+"\n"), 0600); err != nil {
				return fmt.Errorf("write jwt.secret: %w", err)
			}
			log.Printf("[Auth] Wrote a new admin JWT key to %s. Set GS_JWT_SECRET to manage the key outside the data directory.", path)
		}
	}
	if len(secret) < minJWTSecretLen {
		return fmt.Errorf("GS_JWT_SECRET must be at least %d characters", minJWTSecretLen)
	}
	hmacSampleSecret = []byte(secret)
	return nil
}
