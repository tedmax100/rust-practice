//! 簽發端：用私鑰簽 access token，並以 JWK 公布公鑰。

use jsonwebtoken::errors::Error as JwtError;
use jsonwebtoken::jwk::Jwk;
use jsonwebtoken::{Algorithm, EncodingKey, Header};

use crate::verifier::{Claims, ACCESS_TOKEN_TYPE};

/// 一把簽章金鑰，以及它的代號與演算法。
pub struct Issuer {
    kid: String,
    algorithm: Algorithm,
    key: EncodingKey,
}

impl Issuer {
    /// 從 PKCS#8 PEM 私鑰建立。
    ///
    /// # Errors
    ///
    /// PEM 不是 PKCS#8 格式的 EC 私鑰時回傳錯誤。
    pub fn new(kid: &str, algorithm: Algorithm, pkcs8_pem: &str) -> Result<Self, JwtError> {
        let key = EncodingKey::from_ec_pem(pkcs8_pem.as_bytes())?;
        Ok(Self {
            kid: kid.to_owned(),
            algorithm,
            key,
        })
    }

    /// 要放進 JWKS 的公鑰。每把金鑰都標明自己的 `kid` 與 `alg`。
    ///
    /// # Errors
    ///
    /// 金鑰與演算法不相符（例如 P-256 私鑰配 ES384）時回傳錯誤。
    pub fn jwk(&self) -> Result<Jwk, JwtError> {
        let mut jwk = Jwk::from_encoding_key(&self.key, self.algorithm)?;
        jwk.common.key_id = Some(self.kid.clone());
        Ok(jwk)
    }

    /// 簽發 access token。
    ///
    /// # Errors
    ///
    /// 金鑰與演算法不相符時回傳錯誤。
    pub fn issue(&self, claims: &Claims) -> Result<String, JwtError> {
        let mut header = Header::new(self.algorithm);
        header.typ = Some(ACCESS_TOKEN_TYPE.to_owned());
        header.kid = Some(self.kid.clone());
        jsonwebtoken::encode(&header, claims, &self.key)
    }
}
