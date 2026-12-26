//! 驗證端：零信任架構裡，每個請求都要通過的檢查點。

use std::collections::HashMap;
use std::error;
use std::fmt;

use jsonwebtoken::errors::Error as JwtError;
use jsonwebtoken::jwk::{AlgorithmParameters, EllipticCurve, Jwk, JwkSet, KeyAlgorithm};
use jsonwebtoken::{Algorithm, DecodingKey, Validation};
use serde::{Deserialize, Serialize};

/// Access token 的 `typ`（RFC 9068），避免把 ID token 當成 access token 用。
pub const ACCESS_TOKEN_TYPE: &str = "at+jwt";

/// 容許的時鐘誤差。`jsonwebtoken` 預設 60 秒，對短效 token 偏長。
const CLOCK_SKEW_SECONDS: u64 = 30;

/// 本機決定接受哪些演算法。token 和 JWKS 都不能放寬它。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Policy {
    /// 遷移期間：同時接受 ES384 與舊的 ES256。
    MigratingFromEs256,
    /// 遷移完成：只接受 ES384。
    Es384Only,
}

impl Policy {
    /// 回傳演算法與它必須使用的曲線；不接受就是 `None`。
    fn accept(self, algorithm: KeyAlgorithm) -> Option<(Algorithm, EllipticCurve)> {
        match (self, algorithm) {
            (_, KeyAlgorithm::ES384) => Some((Algorithm::ES384, EllipticCurve::P384)),
            (Self::MigratingFromEs256, KeyAlgorithm::ES256) => {
                Some((Algorithm::ES256, EllipticCurve::P256))
            }
            _ => None,
        }
    }
}

/// Access token 的內容。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Claims {
    pub iss: String,
    pub sub: String,
    pub aud: String,
    pub exp: u64,
    pub jti: String,
}

/// 通過所有檢查的 token。
#[derive(Debug, PartialEq, Eq)]
pub struct VerifiedToken {
    pub claims: Claims,
    /// 記進 log，就能看出還有多少 ES256 流量。
    pub algorithm: Algorithm,
}

/// 拒絕的原因。只寫進 log，對外一律回 401。
#[derive(Debug)]
pub enum Rejection {
    /// `typ` 不是 access token。
    WrongType,
    /// 沒有 `kid`，或 `kid` 不在信任清單內。
    UnknownKey,
    /// 格式、演算法、簽章或 claim 不符。
    Invalid(JwtError),
}

impl fmt::Display for Rejection {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::WrongType => f.write_str("不是 access token"),
            Self::UnknownKey => f.write_str("不信任的金鑰"),
            Self::Invalid(cause) => write!(f, "驗證失敗：{cause}"),
        }
    }
}

impl error::Error for Rejection {}

/// JWKS 的內容有問題，無法建立驗證器。
#[derive(Debug)]
pub enum KeySetError {
    /// 金鑰沒有 `kid`。
    MissingKeyId,
    /// 兩把金鑰使用同一個 `kid`。
    DuplicateKeyId(String),
    /// `alg` 與實際的曲線不符，例如宣稱 ES384 卻是 P-256。
    CurveMismatch(String),
    /// 座標無法解碼。
    InvalidKey(JwtError),
}

impl fmt::Display for KeySetError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::MissingKeyId => f.write_str("金鑰沒有 kid"),
            Self::DuplicateKeyId(kid) => write!(f, "kid 重複：{kid}"),
            Self::CurveMismatch(kid) => write!(f, "alg 與曲線不符：{kid}"),
            Self::InvalidKey(cause) => write!(f, "金鑰無法解碼：{cause}"),
        }
    }
}

impl error::Error for KeySetError {}

/// 一把信任的公鑰，以及只屬於它的驗證規則。
struct TrustedKey {
    key: DecodingKey,
    validation: Validation,
}

/// 驗證 access token。只信任建立時給的金鑰。
pub struct TokenVerifier {
    keys: HashMap<String, TrustedKey>,
}

impl TokenVerifier {
    /// 從簽發者的 JWKS 建立。`policy` 不接受的金鑰會被忽略。
    ///
    /// # Errors
    ///
    /// 要採用的金鑰缺少 `kid`、`kid` 重複、曲線不符或無法解碼時回傳錯誤。
    pub fn from_jwks(
        jwks: &JwkSet,
        policy: Policy,
        issuer: &str,
        audience: &str,
    ) -> Result<Self, KeySetError> {
        let mut keys = HashMap::new();
        for jwk in &jwks.keys {
            let Some((algorithm, curve)) = jwk
                .common
                .key_algorithm
                .and_then(|algorithm| policy.accept(algorithm))
            else {
                continue;
            };
            let kid = jwk.common.key_id.clone().ok_or(KeySetError::MissingKeyId)?;
            if !uses_curve(jwk, &curve) {
                return Err(KeySetError::CurveMismatch(kid));
            }
            let trusted = TrustedKey {
                key: DecodingKey::from_jwk(jwk).map_err(KeySetError::InvalidKey)?,
                validation: strict_validation(algorithm, issuer, audience),
            };
            if keys.insert(kid.clone(), trusted).is_some() {
                return Err(KeySetError::DuplicateKeyId(kid));
            }
        }
        Ok(Self { keys })
    }

    /// 驗證一個 access token。
    ///
    /// # Errors
    ///
    /// 任何一項檢查不通過就回傳 [`Rejection`]。
    pub fn verify(&self, token: &str) -> Result<VerifiedToken, Rejection> {
        let header = jsonwebtoken::decode_header(token).map_err(Rejection::Invalid)?;
        if header.typ.as_deref() != Some(ACCESS_TOKEN_TYPE) {
            return Err(Rejection::WrongType);
        }
        // 只用 kid 查本機的信任清單。標頭裡的 jwk、jku、x5c 一律不看。
        let kid = header.kid.ok_or(Rejection::UnknownKey)?;
        let trusted = self.keys.get(&kid).ok_or(Rejection::UnknownKey)?;
        // 演算法由金鑰決定；token 的 alg 不一致就會被拒絕。
        let token = jsonwebtoken::decode::<Claims>(token, &trusted.key, &trusted.validation)
            .map_err(Rejection::Invalid)?;
        Ok(VerifiedToken {
            claims: token.claims,
            algorithm: token.header.alg,
        })
    }
}

/// `DecodingKey::from_jwk` 不檢查 `alg` 與 `crv` 是否相符，所以自己檢查。
fn uses_curve(jwk: &Jwk, expected: &EllipticCurve) -> bool {
    matches!(&jwk.algorithm, AlgorithmParameters::EllipticCurve(key) if key.curve == *expected)
}

fn strict_validation(algorithm: Algorithm, issuer: &str, audience: &str) -> Validation {
    let mut validation = Validation::new(algorithm);
    validation.set_issuer(&[issuer]);
    validation.set_audience(&[audience]);
    // 預設只要求 exp：缺少 iss 或 aud 的 token 會直接通過，所以要明確列為必填。
    validation.set_required_spec_claims(&["exp", "iss", "aud"]);
    validation.validate_nbf = true;
    validation.leeway = CLOCK_SKEW_SECONDS;
    validation
}
