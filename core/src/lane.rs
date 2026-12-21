pub const LINUX: &str = env!("P99_LANE_LINUX");
pub const MACOS: &str = env!("P99_LANE_MACOS");
pub const WEB: &str = env!("P99_LANE_WEB");
pub const ANDROID: &str = env!("P99_LANE_ANDROID");
pub const IOS: &str = env!("P99_LANE_IOS");

#[cfg(target_os = "macos")]
pub const NAME: &str = "macos";
#[cfg(target_os = "macos")]
pub const VERSION: &str = MACOS;
#[cfg(target_os = "macos")]
pub const SHOWN: &str = concat!(env!("P99_LANE_MACOS"), " (macos)");

#[cfg(target_os = "ios")]
pub const NAME: &str = "ios";
#[cfg(target_os = "ios")]
pub const VERSION: &str = IOS;
#[cfg(target_os = "ios")]
pub const SHOWN: &str = concat!(env!("P99_LANE_IOS"), " (ios)");

#[cfg(target_os = "android")]
pub const NAME: &str = "android";
#[cfg(target_os = "android")]
pub const VERSION: &str = ANDROID;
#[cfg(target_os = "android")]
pub const SHOWN: &str = concat!(env!("P99_LANE_ANDROID"), " (android)");

#[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
pub const NAME: &str = "linux";
#[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
pub const VERSION: &str = LINUX;
#[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
pub const SHOWN: &str = concat!(env!("P99_LANE_LINUX"), " (linux)");

pub const NAMES: [&str; 5] = ["linux", "macos", "web", "android", "ios"];

pub fn of(name: &str) -> Option<&'static str> {
    match name {
        "linux" => Some(LINUX),
        "macos" => Some(MACOS),
        "web" => Some(WEB),
        "android" => Some(ANDROID),
        "ios" => Some(IOS),
        _ => None,
    }
}

pub const WIRE: &str = "5.0";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_lane_is_three_numbers_and_this_build_reports_its_own() {
        for name in NAMES {
            let version = of(name).unwrap();
            let parts: Vec<u64> = version.split('.').map(|p| p.parse().unwrap()).collect();
            assert_eq!(parts.len(), 3, "{name} {version}");
            assert!(parts[0] >= 1);
        }
        assert_eq!(of(NAME), Some(VERSION));
        assert_eq!(SHOWN, format!("{VERSION} ({NAME})"));
        assert!(WIRE.split('.').next().unwrap().parse::<u64>().unwrap() >= 5);
    }
}
