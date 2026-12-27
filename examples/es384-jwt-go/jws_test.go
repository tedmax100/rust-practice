package es384jwt

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha512"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
)

func newKey(t *testing.T, curve elliptic.Curve) *ecdsa.PrivateKey {
	t.Helper()
	key, err := ecdsa.GenerateKey(curve, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func fromHex(t *testing.T, text string) []byte {
	t.Helper()
	data, err := hex.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestSignThenVerify(t *testing.T) {
	key := newKey(t, elliptic.P384())
	const payload = `{"sub":"alice"}`
	// 多簽幾次，涵蓋 r 或 s 開頭是 0 的情況。
	for range 600 {
		token, err := Sign([]byte(payload), key)
		if err != nil {
			t.Fatal(err)
		}
		// 96 bytes 的 base64url 固定是 128 個字元。
		if signature := token[strings.LastIndex(token, ".")+1:]; len(signature) != 128 {
			t.Fatalf("簽章長度是 %d 個字元", len(signature))
		}
		got, err := Verify(token, &key.PublicKey)
		if err != nil || string(got) != payload {
			t.Fatalf("Verify() = %q, %v", got, err)
		}
	}
}

func TestVerifyRejects(t *testing.T) {
	key := newKey(t, elliptic.P384())
	token, err := Sign([]byte(`{"role":"user"}`), key)
	if err != nil {
		t.Fatal(err)
	}
	parts := strings.Split(token, ".")
	signingInput := parts[0] + "." + parts[1]
	digest := sha512.Sum384([]byte(signingInput))
	der, err := ecdsa.SignASN1(rand.Reader, key, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	none := encoding.EncodeToString([]byte(`{"alg":"none"}`))
	for name, forged := range map[string]string{
		"改了內容":     parts[0] + "." + encoding.EncodeToString([]byte(`{"role":"admin"}`)) + "." + parts[2],
		"alg none": none + "." + parts[1] + ".",
		"DER 格式":   signingInput + "." + encoding.EncodeToString(der),
		"全是 0":     signingInput + "." + strings.Repeat("A", 128),
		"沒有簽章":     signingInput,
	} {
		if _, err := Verify(forged, &key.PublicKey); !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s：err = %v", name, err)
		}
	}
	if _, err := Verify(token, &newKey(t, elliptic.P384()).PublicKey); !errors.Is(err, ErrInvalidToken) {
		t.Errorf("別人的公鑰：err = %v", err)
	}
}

func TestOtherCurvesAreRejected(t *testing.T) {
	key := newKey(t, elliptic.P256())
	if _, err := Sign(nil, key); !errors.Is(err, ErrWrongCurve) {
		t.Errorf("Sign：err = %v", err)
	}
	if _, err := Verify("a.b.c", &key.PublicKey); !errors.Is(err, ErrWrongCurve) {
		t.Errorf("Verify：err = %v", err)
	}
}

// 與 Rust 範例、互動頁使用同一份 Wycheproof 向量。
func TestWycheproof(t *testing.T) {
	data, err := os.ReadFile("../es384-jwt/tests/vectors/ecdsa_secp384r1_sha384_p1363_test.json")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		NumberOfTests int
		TestGroups    []struct {
			PublicKeyDer string
			Tests        []struct {
				TcID                      int
				Comment, Msg, Sig, Result string
			}
		}
	}
	if err := json.Unmarshal(data, &file); err != nil {
		t.Fatal(err)
	}
	checked := 0
	for _, group := range file.TestGroups {
		parsed, err := x509.ParsePKIXPublicKey(fromHex(t, group.PublicKeyDer))
		if err != nil {
			t.Fatal(err)
		}
		key, ok := parsed.(*ecdsa.PublicKey)
		if !ok {
			t.Fatalf("公鑰型別是 %T", parsed)
		}
		for _, test := range group.Tests {
			accepted := verifySignature(key, fromHex(t, test.Msg), fromHex(t, test.Sig))
			if want := test.Result == "valid"; accepted != want {
				t.Errorf("#%d %s：accepted = %v", test.TcID, test.Comment, accepted)
			}
			checked++
		}
	}
	if checked != 280 || checked != file.NumberOfTests {
		t.Errorf("只檢查了 %d 筆", checked)
	}
}
