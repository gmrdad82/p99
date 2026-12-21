use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use ring::signature::{ED25519, UnparsedPublicKey};

const IV: [u64; 8] = [
    0x6a09e667f3bcc908,
    0xbb67ae8584caa73b,
    0x3c6ef372fe94f82b,
    0xa54ff53a5f1d36f1,
    0x510e527fade682d1,
    0x9b05688c2b3e6c1f,
    0x1f83d9abfb41bd6b,
    0x5be0cd19137e2179,
];

const SIGMA: [[usize; 16]; 10] = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
    [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
    [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
    [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
    [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
    [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
    [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
    [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
    [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
];

fn mix(v: &mut [u64; 16], [a, b, c, d]: [usize; 4], x: u64, y: u64) {
    v[a] = v[a].wrapping_add(v[b]).wrapping_add(x);
    v[d] = (v[d] ^ v[a]).rotate_right(32);
    v[c] = v[c].wrapping_add(v[d]);
    v[b] = (v[b] ^ v[c]).rotate_right(24);
    v[a] = v[a].wrapping_add(v[b]).wrapping_add(y);
    v[d] = (v[d] ^ v[a]).rotate_right(16);
    v[c] = v[c].wrapping_add(v[d]);
    v[b] = (v[b] ^ v[c]).rotate_right(63);
}

fn compress(h: &mut [u64; 8], block: &[u8; 128], counted: u128, last: bool) {
    let mut m = [0u64; 16];
    for (word, bytes) in m.iter_mut().zip(block.chunks_exact(8)) {
        *word = u64::from_le_bytes(bytes.try_into().unwrap_or_default());
    }
    let mut v = [0u64; 16];
    v[..8].copy_from_slice(h);
    v[8..].copy_from_slice(&IV);
    v[12] ^= counted as u64;
    v[13] ^= (counted >> 64) as u64;
    if last {
        v[14] = !v[14];
    }
    for round in 0..12 {
        let s = &SIGMA[round % 10];
        mix(&mut v, [0, 4, 8, 12], m[s[0]], m[s[1]]);
        mix(&mut v, [1, 5, 9, 13], m[s[2]], m[s[3]]);
        mix(&mut v, [2, 6, 10, 14], m[s[4]], m[s[5]]);
        mix(&mut v, [3, 7, 11, 15], m[s[6]], m[s[7]]);
        mix(&mut v, [0, 5, 10, 15], m[s[8]], m[s[9]]);
        mix(&mut v, [1, 6, 11, 12], m[s[10]], m[s[11]]);
        mix(&mut v, [2, 7, 8, 13], m[s[12]], m[s[13]]);
        mix(&mut v, [3, 4, 9, 14], m[s[14]], m[s[15]]);
    }
    for i in 0..8 {
        h[i] ^= v[i] ^ v[i + 8];
    }
}

pub fn blake2b512(data: &[u8]) -> [u8; 64] {
    let mut h = IV;
    h[0] ^= 0x0101_0000 ^ 64;
    let mut counted: u128 = 0;
    let mut rest = data;
    while rest.len() > 128 {
        let (block, tail) = rest.split_at(128);
        counted += 128;
        compress(
            &mut h,
            block.try_into().unwrap_or(&[0; 128]),
            counted,
            false,
        );
        rest = tail;
    }
    let mut block = [0u8; 128];
    block[..rest.len()].copy_from_slice(rest);
    counted += rest.len() as u128;
    compress(&mut h, &block, counted, true);
    let mut out = [0u8; 64];
    for (bytes, word) in out.chunks_exact_mut(8).zip(h) {
        bytes.copy_from_slice(&word.to_le_bytes());
    }
    out
}

pub const BAD: &str = "the release list's signature does not verify";

fn decoded(text: &str) -> Option<Vec<u8>> {
    STANDARD.decode(text.trim()).ok()
}

pub fn public_key(text: &str) -> Result<([u8; 8], [u8; 32]), String> {
    let bad = || "the release key is not a minisign public key".to_owned();
    let raw = decoded(text).ok_or_else(bad)?;
    if raw.len() != 42 || &raw[..2] != b"Ed" {
        return Err(bad());
    }
    let mut id = [0u8; 8];
    id.copy_from_slice(&raw[2..10]);
    let mut key = [0u8; 32];
    key.copy_from_slice(&raw[10..]);
    Ok((id, key))
}

pub fn verify(raw: &[u8], minisig: &[u8], key: &str) -> Result<(), String> {
    let (id, public) = public_key(key)?;
    let text = std::str::from_utf8(minisig).map_err(|_| BAD.to_owned())?;
    let mut lines = text.lines();
    let (Some(untrusted), Some(signature), Some(trusted), Some(global)) =
        (lines.next(), lines.next(), lines.next(), lines.next())
    else {
        return Err(BAD.to_owned());
    };
    let trusted = trusted
        .strip_prefix("trusted comment: ")
        .ok_or_else(|| BAD.to_owned())?;
    if !untrusted.starts_with("untrusted comment:") {
        return Err(BAD.to_owned());
    }
    let signature = decoded(signature).ok_or_else(|| BAD.to_owned())?;
    let global = decoded(global).ok_or_else(|| BAD.to_owned())?;
    if signature.len() != 74 || &signature[..2] != b"ED" || signature[2..10] != id {
        return Err(BAD.to_owned());
    }
    let key = UnparsedPublicKey::new(&ED25519, public);
    let sig = &signature[10..];
    key.verify(&blake2b512(raw), sig)
        .map_err(|_| BAD.to_owned())?;
    let mut signed = sig.to_vec();
    signed.extend_from_slice(trusted.as_bytes());
    key.verify(&signed, &global).map_err(|_| BAD.to_owned())
}

#[cfg(test)]
pub mod sign {
    use super::*;
    use ring::signature::{Ed25519KeyPair, KeyPair};

    pub fn public(seed: &[u8; 32]) -> String {
        let pair = Ed25519KeyPair::from_seed_unchecked(seed).unwrap();
        let mut raw = b"Ed".to_vec();
        raw.extend_from_slice(&seed[..8]);
        raw.extend_from_slice(pair.public_key().as_ref());
        STANDARD.encode(raw)
    }

    pub fn minisig(seed: &[u8; 32], raw: &[u8], trusted: &str) -> Vec<u8> {
        let pair = Ed25519KeyPair::from_seed_unchecked(seed).unwrap();
        let sig = pair.sign(&blake2b512(raw));
        let mut line = b"ED".to_vec();
        line.extend_from_slice(&seed[..8]);
        line.extend_from_slice(sig.as_ref());
        let mut signed = sig.as_ref().to_vec();
        signed.extend_from_slice(trusted.as_bytes());
        let global = pair.sign(&signed);
        format!(
            "untrusted comment: test\n{}\ntrusted comment: {trusted}\n{}\n",
            STANDARD.encode(line),
            STANDARD.encode(global.as_ref())
        )
        .into_bytes()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(bytes: &[u8]) -> String {
        bytes.iter().map(|b| format!("{b:02x}")).collect()
    }

    #[test]
    fn blake2b_matches_the_rfc_vectors() {
        assert_eq!(
            hex(&blake2b512(b"abc")),
            "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923"
        );
        assert_eq!(
            hex(&blake2b512(b"")),
            "786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce"
        );
        let long = vec![7u8; 128 * 3];
        assert_ne!(blake2b512(&long), blake2b512(&long[..128 * 2]));
    }

    #[test]
    fn a_signed_list_verifies_and_any_change_is_refused() {
        let seed = [9u8; 32];
        let key = sign::public(&seed);
        let raw = b"{\"version\":\"1.0.0\"}";
        let sig = sign::minisig(&seed, raw, "timestamp:1\tfile:p99-app/latest.json");
        verify(raw, &sig, &key).unwrap();
        assert_eq!(
            verify(b"{\"version\":\"9.0.0\"}", &sig, &key).unwrap_err(),
            BAD
        );
        let other = sign::public(&[8u8; 32]);
        assert_eq!(verify(raw, &sig, &other).unwrap_err(), BAD);
        let text = String::from_utf8(sig.clone()).unwrap();
        let swapped = text.replace("timestamp:1", "timestamp:2");
        assert_eq!(verify(raw, swapped.as_bytes(), &key).unwrap_err(), BAD);
        let legacy = text.replacen(
            text.lines().nth(1).unwrap(),
            &{
                let mut line = STANDARD.decode(text.lines().nth(1).unwrap()).unwrap();
                line[1] = b'd';
                STANDARD.encode(line)
            },
            1,
        );
        assert_eq!(verify(raw, legacy.as_bytes(), &key).unwrap_err(), BAD);
        verify(raw, &sig, super::super::RELEASE_KEY).unwrap_err();
        public_key(super::super::RELEASE_KEY).unwrap();
    }
}
