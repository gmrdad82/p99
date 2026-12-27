#include "voice.h"

#import <AVFoundation/AVFoundation.h>

@interface P99Voice : NSObject {
@public
    Voice* voice;
    AVPlayerItem* item;
}
@end

@implementation P99Voice
- (void)ended:(NSNotification*)note
{
    dispatch_async(dispatch_get_main_queue(), ^{
        if (self->item && note.object == self->item)
            self->voice->over();
    });
}

- (void)lost:(NSNotification*)note
{
    dispatch_async(dispatch_get_main_queue(), ^{
        if (self->item && note.object == self->item)
            self->voice->broken();
    });
}

#if TARGET_OS_IPHONE
- (void)called:(NSNotification*)note
{
    if ([note.userInfo[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue] != AVAudioSessionInterruptionTypeBegan)
        return;
    dispatch_async(dispatch_get_main_queue(), ^{
        self->voice->finish();
        self->voice->pause();
    });
}
#endif
@end

namespace {
class AppleVoice : public VoiceSide
{
public:
    explicit AppleVoice(Voice* voice)
        : m_ear([[P99Voice alloc] init])
    {
        m_ear->voice = voice;
        NSNotificationCenter* center = NSNotificationCenter.defaultCenter;
        [center addObserver:m_ear selector:@selector(ended:) name:AVPlayerItemDidPlayToEndTimeNotification object:nil];
        [center addObserver:m_ear selector:@selector(lost:) name:AVPlayerItemFailedToPlayToEndTimeNotification object:nil];
#if TARGET_OS_IPHONE
        [center addObserver:m_ear selector:@selector(called:) name:AVAudioSessionInterruptionNotification object:nil];
#endif
    }

    ~AppleVoice() override
    {
        [NSNotificationCenter.defaultCenter removeObserver:m_ear];
        m_ear->item = nil;
        [m_recorder stop];
        [m_player pause];
    }

    void ask(std::function<void(bool)> then) override
    {
        const AVAuthorizationStatus now = [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio];
        if (now != AVAuthorizationStatusNotDetermined)
            return then(now == AVAuthorizationStatusAuthorized);
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL allowed) {
            dispatch_async(dispatch_get_main_queue(), ^{ then(allowed); });
        }];
    }

    bool record(const QString& file) override
    {
        if (!open(true))
            return false;
        NSDictionary* how = @{
            AVFormatIDKey: @(kAudioFormatMPEG4AAC),
            AVSampleRateKey: @(Voice::Rate),
            AVNumberOfChannelsKey: @1,
            AVEncoderBitRateKey: @(Voice::Bits),
        };
        m_recorder = [[AVAudioRecorder alloc] initWithURL:[NSURL fileURLWithPath:file.toNSString()] settings:how error:nil];
        if (m_recorder && [m_recorder record])
            return true;
        m_recorder = nil;
        close();
        return false;
    }

    void finish(std::function<void(bool)> then) override
    {
        const bool kept = m_recorder != nil;
        [m_recorder stop];
        m_recorder = nil;
        close();
        then(kept);
    }

    bool play(const QString& file, const QString& type, int from) override
    {
        if (!open(false))
            return false;
        NSDictionary* how = type.isEmpty() ? nil : @{ AVURLAssetOverrideMIMETypeKey: type.toNSString() };
        AVURLAsset* sound = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:file.toNSString()] options:how];
        m_ear->item = [AVPlayerItem playerItemWithAsset:sound];
        m_player = [AVPlayer playerWithPlayerItem:m_ear->item];
        m_from = from;
        if (from > 0)
            [m_player seekToTime:CMTimeMake(from, 1000) toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero];
        [m_player play];
        return true;
    }

    void pause() override
    {
        if (!m_player)
            return;
        [m_player pause];
        m_player = nil;
        m_ear->item = nil;
        close();
    }

    int at() override
    {
        if (!m_player)
            return -1;
        if (m_ear->item.status == AVPlayerItemStatusFailed) {
            Voice* voice = m_ear->voice;
            dispatch_async(dispatch_get_main_queue(), ^{ voice->broken(); });
            return -1;
        }
        const double now = CMTimeGetSeconds(m_player.currentTime) * 1000;
        return now >= m_from ? int(now) : m_from;
    }

private:
    bool open(bool recording)
    {
#if TARGET_OS_IPHONE
        AVAudioSession* session = AVAudioSession.sharedInstance;
        const BOOL set = recording
            ? [session setCategory:AVAudioSessionCategoryPlayAndRecord mode:AVAudioSessionModeDefault options:AVAudioSessionCategoryOptionDefaultToSpeaker error:nil]
            : [session setCategory:AVAudioSessionCategoryPlayback error:nil];
        return set && [session setActive:YES error:nil];
#else
        Q_UNUSED(recording);
        return true;
#endif
    }

    void close()
    {
#if TARGET_OS_IPHONE
        [AVAudioSession.sharedInstance setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:nil];
#endif
    }

    P99Voice* m_ear;
    AVAudioRecorder* m_recorder = nil;
    AVPlayer* m_player = nil;
    int m_from = 0;
};
}

std::unique_ptr<VoiceSide> VoiceSide::make(Voice* voice)
{
    return std::make_unique<AppleVoice>(voice);
}
