use std::fs;
use std::path::PathBuf;

fn read(path: &str) -> String {
    fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(path))
        .unwrap_or_else(|e| panic!("{path}: {e}"))
}

#[test]
fn iphone_and_ipad_ask_for_the_fastest_display_rate() {
    let cmake = read("ui/qml/P99/CMakeLists.txt");
    let pace = read("ui/app/pace_ios.mm");
    let main = read("ui/app/main.cpp");
    assert!(cmake.contains("plutil -replace CADisableMinimumFrameDurationOnPhone -bool YES"));
    assert!(cmake.contains("app/pace_ios.mm"));
    assert!(pace.contains("maximumFramesPerSecond"));
    assert!(pace.contains(
        "preferredFrameRateRange = CAFrameRateRangeMake(most >= 120 ? 80 : most, most, most)"
    ));
    assert!(pace.contains("P99_FRAMES"));
    assert!(pace.contains("p99-frames: "));
    assert!(main.contains("paceFastest(root)"));
}

#[test]
fn android_votes_for_the_fastest_mode_up_to_120() {
    let guard = read("ui/android/src/com/pitomd/p99/P99Guard.java");
    assert!(guard.contains("FASTEST = 120.5f"));
    assert!(guard.contains("REQUESTED_FRAME_RATE_CATEGORY_HIGH"));
    assert!(guard.contains("setFrameRate(rate"));
}

#[test]
fn the_app_moves_by_time_never_by_counted_ticks() {
    let carry = read("ui/qml/P99/Carry.qml");
    assert!(carry.contains("FrameAnimation"));
    assert!(carry.contains("carry.step(frameTime)"));
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("ui/qml/P99");
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_none_or(|x| x != "qml") {
            continue;
        }
        let text = fs::read_to_string(&path).unwrap();
        for short in [
            "interval: 8\n",
            "interval: 16\n",
            "interval: 17\n",
            "interval: 33\n",
        ] {
            assert!(
                !text.contains(short),
                "{} steps on a frame-sized timer ({}); move by frameTime instead",
                path.display(),
                short.trim()
            );
        }
    }
}
