package es384jwt

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"errors"
	"fmt"
	"maps"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// accessTokenType 是 access token 的 typ（RFC 9068），避免把 ID token 當成 access token 用。
const accessTokenType = "at+jwt"

var (
	// ErrWrongType 表示 typ 不是 access token。
	ErrWrongType = errors.New("不是 access token")
	// ErrUnknownKey 表示 kid 不在信任清單內。
	ErrUnknownKey = errors.New("不信任的金鑰")
)

// Verifier 驗證 access token。只信任建立時給的公鑰。
type Verifier struct {
	keys   map[string]*ecdsa.PublicKey
	parser *jwt.Parser
}

// NewVerifier 以 kid 對應公鑰的清單建立 Verifier。每把公鑰都必須在 P-384 上。
func NewVerifier(keys map[string]*ecdsa.PublicKey, issuer, audience string) (*Verifier, error) {
	for kid, key := range keys {
		// golang-jwt 驗證時不檢查曲線，所以自己檢查。
		if key.Curve != elliptic.P384() {
			return nil, fmt.Errorf("kid %q：%w", kid, ErrWrongCurve)
		}
	}
	parser := jwt.NewParser(
		jwt.WithValidMethods([]string{"ES384"}), // 演算法由驗證端決定
		jwt.WithIssuer(issuer),
		jwt.WithAudience(audience),
		jwt.WithExpirationRequired(), // 預設沒有 exp 也會通過
		jwt.WithLeeway(30*time.Second),
	)
	return &Verifier{keys: maps.Clone(keys), parser: parser}, nil
}

// Verify 驗證一個 access token，成功才回傳 claims。
func (v *Verifier) Verify(token string) (*jwt.RegisteredClaims, error) {
	claims := &jwt.RegisteredClaims{}
	_, err := v.parser.ParseWithClaims(token, claims, func(t *jwt.Token) (any, error) {
		if t.Header["typ"] != accessTokenType {
			return nil, ErrWrongType
		}
		// 只用 kid 查本機的信任清單。標頭裡的 jwk、jku、x5c 一律不看。
		kid, _ := t.Header["kid"].(string)
		key, ok := v.keys[kid]
		if !ok {
			return nil, ErrUnknownKey
		}
		return key, nil
	})
	if err != nil {
		return nil, err
	}
	return claims, nil
}
