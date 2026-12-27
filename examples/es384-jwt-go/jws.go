// Package es384jwt 示範用 Go 簽發與驗證 ES384 JWT。
//
// 這個檔案只用標準函式庫，用來看懂格式；正式環境的 claim 檢查見 [Verifier]。
package es384jwt

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha512"
	"encoding/base64"
	"errors"
	"math/big"
	"strings"
)

const (
	header = `{"alg":"ES384","typ":"JWT"}`
	// R 和 S 各自的長度。
	coordinateSize = 48
)

var (
	// ErrInvalidToken 表示驗證失敗。刻意不說明原因，避免洩漏資訊給攻擊者。
	ErrInvalidToken = errors.New("token 無效")
	// ErrWrongCurve 表示金鑰不在 P-384 上。
	ErrWrongCurve = errors.New("不是 P-384 金鑰")
)

var encoding = base64.RawURLEncoding

// Sign 產生 base64url(標頭).base64url(內容).base64url(R || S)。
func Sign(payload []byte, key *ecdsa.PrivateKey) (string, error) {
	if key.Curve != elliptic.P384() {
		return "", ErrWrongCurve
	}
	signingInput := encoding.EncodeToString([]byte(header)) + "." + encoding.EncodeToString(payload)
	digest := sha512.Sum384([]byte(signingInput)) // SHA-384 放在 crypto/sha512 裡
	// 不用 SignASN1：它輸出 DER，JWT 要的是 R || S。
	r, s, err := ecdsa.Sign(rand.Reader, key, digest[:])
	if err != nil {
		return "", err
	}
	signature := make([]byte, 2*coordinateSize)
	r.FillBytes(signature[:coordinateSize]) // 前面補 0，長度固定 48 bytes
	s.FillBytes(signature[coordinateSize:])
	return signingInput + "." + encoding.EncodeToString(signature), nil
}

// Verify 只檢查標頭和簽章，成功才回傳內容。
func Verify(token string, key *ecdsa.PublicKey) ([]byte, error) {
	if key.Curve != elliptic.P384() {
		return nil, ErrWrongCurve
	}
	parts := strings.Split(token, ".")
	// 只接受這一種標頭，所以 token 無法自己選演算法。
	if len(parts) != 3 || parts[0] != encoding.EncodeToString([]byte(header)) {
		return nil, ErrInvalidToken
	}
	signature, err := encoding.DecodeString(parts[2])
	if err != nil || !verifySignature(key, []byte(parts[0]+"."+parts[1]), signature) {
		return nil, ErrInvalidToken
	}
	payload, err := encoding.DecodeString(parts[1])
	if err != nil {
		return nil, ErrInvalidToken
	}
	return payload, nil
}

func verifySignature(key *ecdsa.PublicKey, message, signature []byte) bool {
	if len(signature) != 2*coordinateSize {
		return false
	}
	digest := sha512.Sum384(message)
	r := new(big.Int).SetBytes(signature[:coordinateSize])
	s := new(big.Int).SetBytes(signature[coordinateSize:])
	return ecdsa.Verify(key, digest[:], r, s)
}
