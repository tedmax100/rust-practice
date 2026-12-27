package es384jwt

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/x509"
	"errors"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	issuer   = "https://auth.example.com"
	audience = "orders-api"
	keyID    = "2026-12-es384"
)

func goodClaims() jwt.MapClaims {
	return jwt.MapClaims{
		"iss": issuer, "sub": "alice", "aud": audience, "jti": "7f3c",
		"exp": time.Now().Add(5 * time.Minute).Unix(),
	}
}

// issue 簽一個 token。edit 可以改標頭和 claims，模擬攻擊者或設定錯誤。
func issue(t *testing.T, method jwt.SigningMethod, key any, edit func(header map[string]any, claims jwt.MapClaims)) string {
	t.Helper()
	claims := goodClaims()
	token := jwt.NewWithClaims(method, claims)
	token.Header["typ"], token.Header["kid"] = accessTokenType, keyID
	if edit != nil {
		edit(token.Header, claims)
	}
	signed, err := token.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return signed
}

func newVerifier(t *testing.T, key *ecdsa.PublicKey) *Verifier {
	t.Helper()
	verifier, err := NewVerifier(map[string]*ecdsa.PublicKey{keyID: key}, issuer, audience)
	if err != nil {
		t.Fatal(err)
	}
	return verifier
}

func TestValidTokenIsAccepted(t *testing.T) {
	key := newKey(t, elliptic.P384())
	claims, err := newVerifier(t, &key.PublicKey).Verify(issue(t, jwt.SigningMethodES384, key, nil))
	if err != nil {
		t.Fatal(err)
	}
	if claims.Subject != "alice" || claims.ID != "7f3c" {
		t.Errorf("claims = %+v", claims)
	}
}

func TestForgedTokensAreRejected(t *testing.T) {
	key, attacker := newKey(t, elliptic.P384()), newKey(t, elliptic.P384())
	public, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	set := func(name string, value any) func(map[string]any, jwt.MapClaims) {
		return func(_ map[string]any, claims jwt.MapClaims) { claims[name] = value }
	}
	drop := func(name string) func(map[string]any, jwt.MapClaims) {
		return func(_ map[string]any, claims jwt.MapClaims) { delete(claims, name) }
	}
	es384 := jwt.SigningMethodES384
	for name, test := range map[string]struct {
		token string
		want  error
	}{
		"alg none":    {issue(t, jwt.SigningMethodNone, jwt.UnsafeAllowNoneSignatureType, nil), jwt.ErrTokenSignatureInvalid},
		"公鑰當 HMAC 密鑰": {issue(t, jwt.SigningMethodHS384, public, nil), jwt.ErrTokenSignatureInvalid},
		"降級成 ES256":   {issue(t, jwt.SigningMethodES256, newKey(t, elliptic.P256()), nil), jwt.ErrTokenSignatureInvalid},
		"標頭自帶公鑰":      {issue(t, es384, attacker, func(h map[string]any, _ jwt.MapClaims) { h["jwk"] = public }), jwt.ErrTokenSignatureInvalid},
		"不認識的 kid":    {issue(t, es384, key, func(h map[string]any, _ jwt.MapClaims) { h["kid"] = "stranger" }), ErrUnknownKey},
		"沒有 kid":      {issue(t, es384, key, func(h map[string]any, _ jwt.MapClaims) { delete(h, "kid") }), ErrUnknownKey},
		"ID token":    {issue(t, es384, key, func(h map[string]any, _ jwt.MapClaims) { h["typ"] = "JWT" }), ErrWrongType},
		"別人的 aud":     {issue(t, es384, key, set("aud", "billing-api")), jwt.ErrTokenInvalidAudience},
		"別人的 iss":     {issue(t, es384, key, set("iss", "https://evil.example")), jwt.ErrTokenInvalidIssuer},
		"過期超過 30 秒":   {issue(t, es384, key, set("exp", time.Now().Add(-31*time.Second).Unix())), jwt.ErrTokenExpired},
		"沒有 aud":      {issue(t, es384, key, drop("aud")), jwt.ErrTokenRequiredClaimMissing},
		"沒有 iss":      {issue(t, es384, key, drop("iss")), jwt.ErrTokenRequiredClaimMissing},
		"沒有 exp":      {issue(t, es384, key, drop("exp")), jwt.ErrTokenRequiredClaimMissing},
		"空字串":         {"", jwt.ErrTokenMalformed},
	} {
		if _, err := newVerifier(t, &key.PublicKey).Verify(test.token); !errors.Is(err, test.want) {
			t.Errorf("%s：err = %v，預期 %v", name, err, test.want)
		}
	}
}

// golang-jwt 的預設行為：aud 一設定就是必填，exp 卻要另外要求。
func TestLibraryDefaults(t *testing.T) {
	key := newKey(t, elliptic.P384())
	keyfunc := func(*jwt.Token) (any, error) { return &key.PublicKey, nil }
	without := func(name string) string {
		return issue(t, jwt.SigningMethodES384, key, func(_ map[string]any, claims jwt.MapClaims) { delete(claims, name) })
	}
	if _, err := jwt.NewParser(jwt.WithAudience(audience)).Parse(without("aud"), keyfunc); !errors.Is(err, jwt.ErrTokenRequiredClaimMissing) {
		t.Errorf("沒有 aud：err = %v", err)
	}
	if _, err := jwt.NewParser().Parse(without("exp"), keyfunc); err != nil {
		t.Errorf("沒有 exp：err = %v", err)
	}
}

func TestP256KeyIsRejectedAtStartup(t *testing.T) {
	key := newKey(t, elliptic.P256())
	_, err := NewVerifier(map[string]*ecdsa.PublicKey{keyID: &key.PublicKey}, issuer, audience)
	if !errors.Is(err, ErrWrongCurve) {
		t.Errorf("err = %v", err)
	}
}
