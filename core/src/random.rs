pub fn random(buf: &mut [u8]) -> Result<(), String> {
    ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), buf)
        .map_err(|_| "the system random source failed".to_owned())
}

pub fn hex_of(len: usize) -> Result<String, String> {
    let mut bytes = vec![0u8; len];
    random(&mut bytes)?;
    Ok(crate::sign::hex(&bytes))
}
